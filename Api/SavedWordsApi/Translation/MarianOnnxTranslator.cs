using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;
using Microsoft.ML.Tokenizers;
using System.Text.Json;

namespace SavedWordsApi.Translation;

public sealed class MarianOnnxTranslator : ITranslationService, IDisposable
{
    private const int BeamWidth = 4;
    private const int MaxInputTokens = 480;
    private const int MaxOutputTokens = 96;
    private readonly object _gate = new();
    private readonly string _modelDirectory;
    private Engine? _engine;

    public MarianOnnxTranslator(string modelDirectory)
    {
        _modelDirectory = modelDirectory;
    }

    public string TranslateToUkrainian(string text, string sourceLanguage)
    {
        if (!string.Equals(sourceLanguage, "en", StringComparison.OrdinalIgnoreCase))
            throw new NotSupportedException("MarianOnnxTranslator supports English-to-Ukrainian only.");

        lock (_gate)
        {
            _engine ??= new Engine(_modelDirectory);
            var translation = _engine.Translate(text);
            if (string.IsNullOrWhiteSpace(translation))
                throw new InvalidDataException("Marian produced an empty English-to-Ukrainian translation.");
            return translation;
        }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _engine?.Dispose();
            _engine = null;
        }
    }

    private sealed class Engine : IDisposable
    {
        private readonly InferenceSession _encoder;
        private readonly InferenceSession _decoder;
        private readonly InferenceSession _decoderWithPast;
        private readonly SentencePieceTokenizer _sourceTokenizer;
        private readonly SentencePieceTokenizer _targetTokenizer;
        private readonly string?[] _sourcePiecesById;
        private readonly string?[] _targetPiecesByModelId;
        private readonly Dictionary<string, int> _modelIdsByPiece;
        private readonly Dictionary<string, int> _targetIdsByPiece;
        private readonly int _decoderStartTokenId;
        private readonly int _endOfSentenceTokenId;
        private readonly int _unknownTokenId;
        private readonly int _maxPositionEmbeddings;

        public Engine(string modelDirectory)
        {
            var encoderPath = Path.Combine(modelDirectory, "encoder_model.onnx");
            var decoderPath = Path.Combine(modelDirectory, "decoder_model.onnx");
            var decoderWithPastPath = Path.Combine(modelDirectory, "decoder_with_past_model.onnx");
            var sourceTokenizerPath = Path.Combine(modelDirectory, "source.spm");
            var targetTokenizerPath = Path.Combine(modelDirectory, "target.spm");
            var configPath = Path.Combine(modelDirectory, "config.json");
            var vocabularyPath = Path.Combine(modelDirectory, "vocab.json");
            var requiredFiles = new[] { encoderPath, decoderPath, decoderWithPastPath, sourceTokenizerPath, targetTokenizerPath, configPath, vocabularyPath };
            var missingFiles = requiredFiles.Where(path => !File.Exists(path)).ToArray();
            if (missingFiles.Length != 0)
            {
                throw new TranslationModelUnavailableException(
                    $"The English-to-Ukrainian ONNX model is incomplete in '{modelDirectory}'. Missing: {string.Join(", ", missingFiles.Select(Path.GetFileName))}. Run Api/download-en-uk-model.ps1.");
            }

            using var config = JsonDocument.Parse(File.ReadAllText(configPath));
            var root = config.RootElement;
            _decoderStartTokenId = root.GetProperty("decoder_start_token_id").GetInt32();
            _endOfSentenceTokenId = root.GetProperty("eos_token_id").GetInt32();
            _maxPositionEmbeddings = root.GetProperty("max_position_embeddings").GetInt32();
            var vocabularySize = root.GetProperty("vocab_size").GetInt32();
            using (var sourceModel = File.OpenRead(sourceTokenizerPath))
                _sourceTokenizer = SentencePieceTokenizer.Create(sourceModel, addBeginningOfSentence: false, addEndOfSentence: false);
            using (var targetModel = File.OpenRead(targetTokenizerPath))
                _targetTokenizer = SentencePieceTokenizer.Create(targetModel, addBeginningOfSentence: false, addEndOfSentence: false);

            using var vocabularyDocument = JsonDocument.Parse(File.ReadAllText(vocabularyPath));
            _modelIdsByPiece = vocabularyDocument.RootElement.EnumerateObject()
                .ToDictionary(item => item.Name, item => item.Value.GetInt32(), StringComparer.Ordinal);
            _targetPiecesByModelId = BuildPiecesById(_modelIdsByPiece, vocabularySize);
            _sourcePiecesById = BuildPiecesById(_sourceTokenizer.Vocabulary);
            _targetIdsByPiece = _targetTokenizer.Vocabulary
                .ToDictionary(item => item.Key, item => item.Value, StringComparer.Ordinal);
            if (!_modelIdsByPiece.TryGetValue("</s>", out var mappedEndOfSentenceId) ||
                mappedEndOfSentenceId != _endOfSentenceTokenId ||
                !_modelIdsByPiece.TryGetValue("<unk>", out var unknownTokenId) ||
                !_modelIdsByPiece.TryGetValue("<pad>", out var padTokenId) ||
                padTokenId != _decoderStartTokenId)
                throw new InvalidDataException("The Marian vocabulary does not match the model's special token IDs.");
            _unknownTokenId = unknownTokenId;

            using var sessionOptions = new Microsoft.ML.OnnxRuntime.SessionOptions
            {
                GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL,
                IntraOpNumThreads = Math.Clamp(Environment.ProcessorCount / 2, 1, 4)
            };
            var encoder = new InferenceSession(encoderPath, sessionOptions);
            InferenceSession? decoder = null;
            InferenceSession? decoderWithPast = null;
            try
            {
                decoder = new InferenceSession(decoderPath, sessionOptions);
                decoderWithPast = new InferenceSession(decoderWithPastPath, sessionOptions);
                RequireInputs(encoder, "input_ids", "attention_mask");
                RequireInputs(decoder, "input_ids", "encoder_hidden_states", "encoder_attention_mask");
                RequireInputs(decoderWithPast, "input_ids", "encoder_attention_mask");
                if (!decoder.OutputMetadata.ContainsKey("logits"))
                    throw new InvalidDataException("The Marian decoder ONNX model must expose a 'logits' output.");
                if (!decoderWithPast.OutputMetadata.ContainsKey("logits"))
                    throw new InvalidDataException("The cached Marian decoder ONNX model must expose a 'logits' output.");

                foreach (var inputName in decoderWithPast.InputMetadata.Keys.Where(name => name.StartsWith("past_key_values.", StringComparison.Ordinal)))
                {
                    var outputName = "present." + inputName["past_key_values.".Length..];
                    if (!decoder.OutputMetadata.ContainsKey(outputName))
                        throw new InvalidDataException($"The Marian decoder is missing cache output '{outputName}'.");
                }
                _encoder = encoder;
                _decoder = decoder;
                _decoderWithPast = decoderWithPast;
            }
            catch
            {
                encoder.Dispose();
                decoder?.Dispose();
                decoderWithPast?.Dispose();
                throw;
            }
        }

        public string Translate(string text)
        {
            var sourcePieces = _sourceTokenizer.EncodeToIds(text).ToArray();
            var sourceIds = new int[sourcePieces.Length + 1];
            // Marian's exported vocabulary orders pieces differently from the raw SentencePiece model.
            for (var index = 0; index < sourcePieces.Length; index++)
            {
                var piece = GetPiece(_sourcePiecesById, sourcePieces[index]);
                sourceIds[index] = _modelIdsByPiece.TryGetValue(piece, out var modelId) ? modelId : _unknownTokenId;
            }
            sourceIds[^1] = _endOfSentenceTokenId;
            if (sourcePieces.Length == 0 || sourceIds.Length > MaxInputTokens)
                throw new ArgumentException($"Translation input must tokenize to 1-{MaxInputTokens} tokens.", nameof(text));

            var inputIds = CreateLongTensor(sourceIds);
            var attentionMask = CreateLongTensor(Enumerable.Repeat(1, sourceIds.Length).ToArray());
            using var encoded = _encoder.Run(new[]
            {
                NamedOnnxValue.CreateFromTensor("input_ids", inputIds),
                NamedOnnxValue.CreateFromTensor("attention_mask", attentionMask)
            });
            var hiddenStates = encoded.Single(output => output.Name == "last_hidden_state").AsTensor<float>();

            var activeBeams = new List<Beam> { new(_decoderStartTokenId, Array.Empty<int>(), 0, null) };
            var completedBeams = new List<Beam>();
            var outputLimit = Math.Min(MaxOutputTokens, _maxPositionEmbeddings);
            for (var step = 0; step < outputLimit; step++)
            {
                var nextBeams = new List<Beam>();
                using var decoderOutput = step == 0
                    ? _decoder.Run(new[]
                    {
                        NamedOnnxValue.CreateFromTensor("input_ids", CreateLongTensor(new[] { _decoderStartTokenId })),
                        NamedOnnxValue.CreateFromTensor("encoder_hidden_states", hiddenStates),
                        NamedOnnxValue.CreateFromTensor("encoder_attention_mask", attentionMask)
                    })
                    : RunCachedDecoder(activeBeams, attentionMask);

                var logits = decoderOutput.Single(output => output.Name == "logits").AsTensor<float>();
                var dimensions = logits.Dimensions.ToArray();
                if (dimensions.Length != 3 || dimensions[0] != activeBeams.Count || dimensions[1] != 1)
                    throw new InvalidDataException("The Marian decoder returned an unexpected logits shape.");

                var logitsData = logits.ToArray();
                var vocabSize = dimensions[2];
                for (var beamIndex = 0; beamIndex < activeBeams.Count; beamIndex++)
                {
                    var beam = activeBeams[beamIndex];
                    var candidates = GetTopLogProbabilities(
                        logitsData,
                        beamIndex * vocabSize,
                        vocabSize,
                        BeamWidth + 1,
                        _decoderStartTokenId);
                    var cache = CopyCache(decoderOutput, beam.Cache, beamIndex, activeBeams.Count);

                    foreach (var candidate in candidates)
                    {
                        var generatedIds = new int[beam.GeneratedIds.Length + 1];
                        Array.Copy(beam.GeneratedIds, generatedIds, beam.GeneratedIds.Length);
                        generatedIds[^1] = candidate.TokenId;
                        var nextBeam = new Beam(candidate.TokenId, generatedIds, beam.LogProbability + candidate.LogProbability, cache);

                        if (candidate.TokenId == _endOfSentenceTokenId)
                            completedBeams.Add(nextBeam);
                        else
                            nextBeams.Add(nextBeam);
                    }
                }

                completedBeams = completedBeams
                    .OrderByDescending(beam => beam.LengthNormalizedScore)
                    .Take(BeamWidth)
                    .ToList();
                activeBeams = nextBeams
                    .OrderByDescending(beam => beam.LogProbability)
                    .Take(BeamWidth)
                    .ToList();
                if (activeBeams.Count == 0 || completedBeams.Count == BeamWidth)
                    break;
            }

            var finalBeams = completedBeams.Count > 0 ? completedBeams : activeBeams;
            var bestBeam = finalBeams.OrderByDescending(beam => beam.LengthNormalizedScore).First();
            var targetIds = bestBeam.GeneratedIds
                .Where(tokenId => tokenId != _endOfSentenceTokenId && tokenId != _decoderStartTokenId)
                .Select(tokenId =>
                {
                    var piece = GetPiece(_targetPiecesByModelId, tokenId);
                    return _targetIdsByPiece.TryGetValue(piece, out var targetId)
                        ? targetId
                        : throw new InvalidDataException($"The target tokenizer does not contain model token '{piece}'.");
                });
            var translation = _targetTokenizer.Decode(targetIds).Trim();
            if (translation.Length == 0)
                throw new InvalidDataException("The model generated no decodable text.");
            return translation;
        }

        private IDisposableReadOnlyCollection<DisposableNamedOnnxValue> RunCachedDecoder(
            IReadOnlyList<Beam> beams,
            DenseTensor<long> attentionMask)
        {
            var inputIds = new DenseTensor<long>(new[] { beams.Count, 1 });
            for (var index = 0; index < beams.Count; index++)
                inputIds[index, 0] = beams[index].NextTokenId;

            var inputs = new List<NamedOnnxValue>
            {
                NamedOnnxValue.CreateFromTensor("input_ids", inputIds),
                NamedOnnxValue.CreateFromTensor("encoder_attention_mask", RepeatRows(attentionMask, beams.Count))
            };
            foreach (var inputName in _decoderWithPast.InputMetadata.Keys.Where(name => name.StartsWith("past_key_values.", StringComparison.Ordinal)))
            {
                var tensors = beams.Select(beam =>
                    beam.Cache!.PastKeyValues.TryGetValue(inputName, out var tensor)
                        ? tensor
                        : throw new InvalidDataException($"The Marian decoder cache is missing input '{inputName}'."));
                inputs.Add(NamedOnnxValue.CreateFromTensor(inputName, CombineBatch(tensors)));
            }
            return _decoderWithPast.Run(inputs);
        }

        private CacheState CopyCache(
            IDisposableReadOnlyCollection<DisposableNamedOnnxValue> decoderOutput,
            CacheState? previousCache,
            int batchIndex,
            int batchSize)
        {
            var outputByName = decoderOutput.ToDictionary(output => output.Name, StringComparer.Ordinal);
            var pastKeyValues = new Dictionary<string, DenseTensor<float>>(StringComparer.Ordinal);
            foreach (var inputName in _decoderWithPast.InputMetadata.Keys.Where(name => name.StartsWith("past_key_values.", StringComparison.Ordinal)))
            {
                var outputName = "present." + inputName["past_key_values.".Length..];
                if (outputByName.TryGetValue(outputName, out var output))
                {
                    var tensor = output.AsTensor<float>();
                    pastKeyValues.Add(inputName, SliceBatch(tensor, batchIndex, batchSize));
                }
                else if (previousCache is not null && previousCache.PastKeyValues.TryGetValue(inputName, out var previousTensor))
                {
                    pastKeyValues.Add(inputName, previousTensor);
                }
                else
                {
                    throw new InvalidDataException($"The Marian decoder did not provide cache tensor '{outputName}'.");
                }
            }
            return new CacheState(pastKeyValues);
        }

        private static DenseTensor<long> RepeatRows(DenseTensor<long> tensor, int rowCount)
        {
            var row = tensor.ToArray();
            var values = new long[row.Length * rowCount];
            for (var index = 0; index < rowCount; index++)
                Array.Copy(row, 0, values, index * row.Length, row.Length);
            return new DenseTensor<long>(values, new[] { rowCount, row.Length });
        }

        private static DenseTensor<float> CombineBatch(IEnumerable<DenseTensor<float>> tensors)
        {
            var batch = tensors.ToArray();
            var firstDimensions = batch[0].Dimensions.ToArray();
            var rowSize = batch[0].Length;
            if (batch.Any(tensor => !tensor.Dimensions.SequenceEqual(firstDimensions)))
                throw new InvalidDataException("The Marian decoder cache tensors have incompatible shapes.");

            var dimensions = (int[])firstDimensions.Clone();
            dimensions[0] = batch.Length;
            var values = new float[rowSize * batch.Length];
            for (var index = 0; index < batch.Length; index++)
                Array.Copy(batch[index].ToArray(), 0, values, index * rowSize, rowSize);
            return new DenseTensor<float>(values, dimensions);
        }

        private static DenseTensor<float> SliceBatch(Tensor<float> tensor, int batchIndex, int batchSize)
        {
            var dimensions = tensor.Dimensions.ToArray();
            if (dimensions.Length == 0 || dimensions[0] != batchSize)
                throw new InvalidDataException("The Marian decoder returned an unexpected cache tensor shape.");

            var values = tensor.ToArray();
            var rowSize = values.Length / batchSize;
            var row = new float[rowSize];
            Array.Copy(values, batchIndex * rowSize, row, 0, rowSize);
            dimensions[0] = 1;
            return new DenseTensor<float>(row, dimensions);
        }

        private static DenseTensor<long> CreateLongTensor(IReadOnlyCollection<int> values)
        {
            var tensor = new DenseTensor<long>(new[] { 1, values.Count });
            var index = 0;
            foreach (var value in values)
                tensor[0, index++] = value;
            return tensor;
        }

        private static IReadOnlyList<TokenCandidate> GetTopLogProbabilities(
            float[] values,
            int offset,
            int length,
            int candidateCount,
            int suppressedTokenId)
        {
            var maxValue = float.NegativeInfinity;
            for (var index = 0; index < length; index++)
            {
                if (index == suppressedTokenId)
                    continue;
                var value = values[offset + index];
                if (!float.IsFinite(value))
                    continue;
                if (value > maxValue)
                    maxValue = value;
            }

            if (float.IsNegativeInfinity(maxValue))
                throw new InvalidDataException("The Marian decoder returned no finite token scores.");

            var expSum = 0d;
            for (var index = 0; index < length; index++)
            {
                if (index == suppressedTokenId)
                    continue;
                var value = values[offset + index];
                if (float.IsFinite(value))
                    expSum += Math.Exp(value - maxValue);
            }

            var logNormalizer = maxValue + Math.Log(expSum);
            var top = new PriorityQueue<int, double>();
            for (var index = 0; index < length; index++)
            {
                if (index == suppressedTokenId || !float.IsFinite(values[offset + index]))
                    continue;
                var logProbability = values[offset + index] - logNormalizer;
                if (top.Count < candidateCount)
                    top.Enqueue(index, logProbability);
                else if (top.TryPeek(out _, out var lowestProbability) && logProbability > lowestProbability)
                {
                    top.Dequeue();
                    top.Enqueue(index, logProbability);
                }
            }

            return top.UnorderedItems
                .Select(item => new TokenCandidate(item.Element, item.Priority))
                .OrderByDescending(item => item.LogProbability)
                .ToArray();
        }

        private static string?[] BuildPiecesById(IReadOnlyDictionary<string, int> vocabulary, int? expectedCount = null)
        {
            var count = expectedCount ?? vocabulary.Values.Max() + 1;
            var pieces = new string?[count];
            foreach (var (piece, id) in vocabulary)
            {
                if (id < 0 || id >= count)
                    throw new InvalidDataException("A tokenizer vocabulary ID is outside the configured model vocabulary.");
                pieces[id] = piece;
            }
            return pieces;
        }

        private static string GetPiece(string?[] piecesById, int id)
        {
            if (id < 0 || id >= piecesById.Length || piecesById[id] is not { } piece)
                throw new InvalidDataException($"Tokenizer returned unknown token ID {id}.");
            return piece;
        }

        private static void RequireInputs(InferenceSession session, params string[] names)
        {
            var missing = names.Where(name => !session.InputMetadata.ContainsKey(name)).ToArray();
            if (missing.Length != 0)
                throw new InvalidDataException($"ONNX model '{session.ModelMetadata.GraphName}' is missing expected inputs: {string.Join(", ", missing)}.");
        }

        private sealed record Beam(int NextTokenId, int[] GeneratedIds, double LogProbability, CacheState? Cache)
        {
            public double LengthNormalizedScore => LogProbability / Math.Max(1, GeneratedIds.Length);
        }

        private sealed record CacheState(IReadOnlyDictionary<string, DenseTensor<float>> PastKeyValues);

        private sealed record TokenCandidate(int TokenId, double LogProbability);

        public void Dispose()
        {
            _encoder.Dispose();
            _decoder.Dispose();
            _decoderWithPast.Dispose();
        }
    }
}

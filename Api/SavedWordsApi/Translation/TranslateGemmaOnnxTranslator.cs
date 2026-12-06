using Microsoft.ML.OnnxRuntimeGenAI;

namespace SavedWordsApi.Translation;

public sealed class TranslateGemmaOnnxTranslator : ITranslationService, IDisposable
{
    private const int MaxOutputTokens = 128;
    private readonly object _gate = new();
    private readonly string _modelDirectory;
    private Model? _model;
    private Tokenizer? _tokenizer;

    public TranslateGemmaOnnxTranslator(string modelDirectory)
    {
        _modelDirectory = modelDirectory;
    }

    public string TranslateToUkrainian(string text, string sourceLanguage)
    {
        if (!string.Equals(sourceLanguage, "en", StringComparison.OrdinalIgnoreCase))
            throw new NotSupportedException("TranslateGemmaOnnxTranslator supports English-to-Ukrainian only.");

        lock (_gate)
        {
            EnsureModelLoaded();

            var prompt = BuildPrompt(text);
            using var inputTokens = _tokenizer!.Encode(prompt);
            var inputLength = inputTokens[0].Length;
            using var generatorParams = new GeneratorParams(_model!);
            generatorParams.SetSearchOption("do_sample", false);
            generatorParams.SetSearchOption("max_length", inputLength + MaxOutputTokens);

            using var generator = new Generator(_model!, generatorParams);
            generator.AppendTokens(inputTokens[0]);
            while (!generator.IsDone())
                generator.GenerateNextToken();

            var sequence = generator.GetSequence(0);
            if (sequence.Length <= inputLength)
                throw new InvalidDataException("TranslateGemma generated no output tokens.");

            var translation = _tokenizer.Decode(sequence[inputLength..])
                .Replace("<end_of_turn>", "", StringComparison.Ordinal)
                .Replace("<eos>", "", StringComparison.Ordinal)
                .Trim();
            if (translation.Length == 0)
                throw new InvalidDataException("TranslateGemma generated no decodable text.");
            return translation;
        }
    }

    private void EnsureModelLoaded()
    {
        if (_model is not null)
            return;

        var requiredFiles = new[]
        {
            "model.onnx",
            "model.onnx.data",
            "genai_config.json",
            "tokenizer.json",
            "tokenizer_config.json",
            "special_tokens_map.json",
            "GEMMA_TERMS_OF_USE.txt",
            "NOTICE"
        };
        var missingFiles = requiredFiles
            .Where(file => !File.Exists(Path.Combine(_modelDirectory, file)))
            .ToArray();
        if (missingFiles.Length != 0)
        {
            throw new TranslationModelUnavailableException(
                $"The TranslateGemma model is incomplete in '{_modelDirectory}'. Missing: {string.Join(", ", missingFiles)}. Run Api\\download-translategemma-model.ps1.");
        }

        _model = new Model(_modelDirectory);
        try
        {
            _tokenizer = new Tokenizer(_model);
        }
        catch
        {
            _tokenizer?.Dispose();
            _tokenizer = null;
            _model.Dispose();
            _model = null;
            throw;
        }
    }

    private static string BuildPrompt(string text) =>
        "<bos><start_of_turn>user\n" +
        "You are a professional English (en) to Ukrainian (uk) translator. Your goal is to accurately " +
        "convey the meaning and nuances of the original English text while adhering to Ukrainian grammar, " +
        "vocabulary, and cultural sensitivities.\n" +
        "Produce only the Ukrainian translation, without any additional explanations or commentary. " +
        "Please translate the following English text into Ukrainian:\n\n\n" +
        text.Trim() +
        "<end_of_turn>\n<start_of_turn>model\n";

    public void Dispose()
    {
        lock (_gate)
        {
            _tokenizer?.Dispose();
            _tokenizer = null;
            _model?.Dispose();
            _model = null;
        }
    }
}

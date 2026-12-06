using System.Diagnostics;
using System.Text.Json;

namespace SavedWordsApi.Translation;

public sealed class QuickMtTranslator : ITranslationService, IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);
    private static readonly TimeSpan TranslationTimeout = TimeSpan.FromSeconds(45);
    private readonly object _gate = new();
    private readonly string _modelDirectory;
    private readonly string _pythonExecutable;
    private readonly string _workerPath;
    private Process? _worker;
    private StreamWriter? _input;
    private StreamReader? _output;

    public QuickMtTranslator(string modelDirectory, string pythonExecutable, string workerPath)
    {
        _modelDirectory = modelDirectory;
        _pythonExecutable = pythonExecutable;
        _workerPath = workerPath;
    }

    public string TranslateToUkrainian(string text, string sourceLanguage)
    {
        lock (_gate)
        {
            EnsureWorkerStarted();
            try
            {
                _input!.WriteLine(JsonSerializer.Serialize(new WorkerRequest(text, sourceLanguage), JsonOptions));
                _input.Flush();
                var responseLine = _output!.ReadLineAsync().WaitAsync(TranslationTimeout).GetAwaiter().GetResult();
                if (responseLine is null)
                {
                    StopWorker();
                    throw new InvalidOperationException("The QuickMT worker exited before returning a translation.");
                }

                var response = JsonSerializer.Deserialize<WorkerResponse>(responseLine, JsonOptions);
                if (response?.Error is { Length: > 0 } error)
                    throw new InvalidOperationException($"QuickMT translation failed: {error}");
                if (string.IsNullOrWhiteSpace(response?.TranslatedText))
                    throw new InvalidDataException("QuickMT returned an empty translation.");
                return response.TranslatedText;
            }
            catch (TimeoutException)
            {
                StopWorker();
                throw new InvalidOperationException("QuickMT translation exceeded the 45 second limit.");
            }
            catch (IOException)
            {
                StopWorker();
                throw;
            }
        }
    }

    private void EnsureWorkerStarted()
    {
        if (_worker is { HasExited: false })
            return;
        StopWorker();

        var requiredFiles = new[] { "model.bin", "config.json", "src.spm.model", "tgt.spm.model" };
        var missing = requiredFiles.Where(file => !File.Exists(Path.Combine(_modelDirectory, file))).ToArray();
        var polishModelDirectory = Path.Combine(_modelDirectory, "pl-en");
        var missingPolishFiles = requiredFiles
            .Where(file => !File.Exists(Path.Combine(polishModelDirectory, file)))
            .Select(file => $"pl-en\\{file}")
            .ToArray();
        missing = missing.Concat(missingPolishFiles).ToArray();
        if (missing.Length != 0)
            throw new TranslationModelUnavailableException(
                $"QuickMT is not installed in '{_modelDirectory}'. Missing: {string.Join(", ", missing)}. Run Api\\install-quickmt-model.ps1.");
        if (!File.Exists(_workerPath))
            throw new TranslationModelUnavailableException($"QuickMT worker script was not found at '{_workerPath}'.");

        var startInfo = new ProcessStartInfo
        {
            FileName = _pythonExecutable,
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            StandardInputEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
            StandardOutputEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
            StandardErrorEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false)
        };
        startInfo.ArgumentList.Add(_workerPath);
        startInfo.ArgumentList.Add(_modelDirectory);

        try
        {
            _worker = Process.Start(startInfo)
                ?? throw new InvalidOperationException("Could not start the QuickMT worker process.");
            _input = _worker.StandardInput;
            _output = _worker.StandardOutput;
            var readyLine = _output.ReadLineAsync().WaitAsync(StartupTimeout).GetAwaiter().GetResult();
            var ready = readyLine is null ? null : JsonSerializer.Deserialize<WorkerResponse>(readyLine, JsonOptions);
            if (ready?.Ready != true)
            {
                var error = ready?.Error ?? "The worker did not report that it was ready.";
                StopWorker();
                throw new TranslationModelUnavailableException($"QuickMT failed to start: {error}");
            }
        }
        catch (System.ComponentModel.Win32Exception ex)
        {
            StopWorker();
            throw new TranslationModelUnavailableException(
                $"Could not start Python at '{_pythonExecutable}'. Run Api\\install-quickmt-model.ps1 or set Translation__PythonExecutable. Details: {ex.Message}");
        }
        catch (TimeoutException ex)
        {
            StopWorker();
            throw new TranslationModelUnavailableException(
                $"QuickMT did not finish loading within {StartupTimeout.TotalMinutes:0} minutes. Details: {ex.Message}");
        }
    }

    private void StopWorker()
    {
        if (_worker is null)
            return;
        try
        {
            if (!_worker.HasExited)
            {
                _input?.Close();
                if (!_worker.WaitForExit(2000))
                    _worker.Kill(entireProcessTree: true);
            }
        }
        catch (InvalidOperationException) { }
        catch (IOException) { }
        finally
        {
            _output?.Dispose();
            _input?.Dispose();
            _worker.Dispose();
            _worker = null;
            _input = null;
            _output = null;
        }
    }

    public void Dispose()
    {
        lock (_gate)
            StopWorker();
    }

    private sealed record WorkerRequest(string Text, string SourceLanguage);
    private sealed record WorkerResponse(bool Ready = false, string? TranslatedText = null, string? Error = null);
}

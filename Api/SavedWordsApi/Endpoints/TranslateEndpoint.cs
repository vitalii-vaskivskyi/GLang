using Microsoft.AspNetCore.Routing;
using SavedWordsApi.Models;
using SavedWordsApi.Translation;
using System.Diagnostics;

namespace SavedWordsApi.Endpoints;

public static class TranslateEndpoint
{
    public static IEndpointRouteBuilder MapTranslateEndpoint(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/translate", (TranslateRequest req, ITranslationService translator, ILogger<Program> logger) =>
        {
            var stopwatch = Stopwatch.StartNew();
            var text = (req.Text ?? "").Trim();
            string? translatedText = null;
            try
            {
                if (text.Length == 0)
                    return Results.BadRequest("Text is required.");
                if (text.Length > 2000)
                    return Results.BadRequest("Text must be 2000 characters or fewer.");
                if (!string.Equals(req.Target, "uk", StringComparison.OrdinalIgnoreCase))
                    return Results.BadRequest("Supported target language: Ukrainian (target: uk).");

                var sourceLanguage = string.IsNullOrWhiteSpace(req.Source) ? "en" : req.Source.Trim().ToLowerInvariant();
                if (sourceLanguage is not ("en" or "pl"))
                    return Results.BadRequest("Supported source languages: English (en) and Polish (pl).");

                translatedText = translator.TranslateToUkrainian(text, sourceLanguage);
                return Results.Ok(new TranslateResponse(translatedText));
            }
            catch (TranslationModelUnavailableException ex)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "Translation model is not installed",
                    detail: ex.Message);
            }
            catch (NotSupportedException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            finally
            {
                logger.LogInformation(
                    "POST /api/translate handled in {ElapsedMilliseconds} ms ({SourceLanguage} to uk).\n{OriginalText} => {TranslatedText}",
                    stopwatch.Elapsed.TotalMilliseconds, req.Source ?? "en", text, translatedText);
            }
        });
        return endpoints;
    }
}

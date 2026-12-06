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
                    return Results.BadRequest("This translation prototype supports English to Ukrainian only (target: uk).");

                translatedText = translator.TranslateEnglishToUkrainian(text);
                return Results.Ok(new TranslateResponse(translatedText));
            }
            catch (TranslationModelUnavailableException ex)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status503ServiceUnavailable,
                    title: "Translation model is not installed",
                    detail: ex.Message);
            }
            catch (ArgumentException ex)
            {
                return Results.BadRequest(ex.Message);
            }
            finally
            {
                logger.LogInformation(
                    "POST /api/translate handled in {ElapsedMilliseconds} ms.\n{OriginalText} => {TranslatedText}",
                    stopwatch.Elapsed.TotalMilliseconds, text, translatedText);
            }
        });
        return endpoints;
    }
}

using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Models;

namespace SavedWordsApi.Endpoints;

public static class GetSavedWordStatusEndpoint
{
    public static IEndpointRouteBuilder MapGetSavedWordStatusEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api/saved-words");
        api.MapGet("/status", async (string? word, string? url, string? sourceLanguage, AppDbContext db) =>
        {
            var normalizedWord = (word ?? "").Trim().ToLowerInvariant();
            if (normalizedWord.Length is 0 or > 100)
                return Results.BadRequest("Word must be 1-100 characters.");

            if (!UrlNormalizer.TryNormalize(url, out var normalizedUrl))
                return Results.BadRequest("Url must be a valid http(s) address.");

            var language = string.IsNullOrWhiteSpace(sourceLanguage) ? "en" : sourceLanguage.Trim().ToLowerInvariant();
            if (language is not ("en" or "pl"))
                return Results.BadRequest("Source language must be 'en' or 'pl'.");

            var urlHash = UrlNormalizer.Hash(normalizedUrl);
            var existing = await db.SavedWords.AsNoTracking()
                .FirstOrDefaultAsync(w => w.WordKey == normalizedWord && w.UrlHash == urlHash && w.SourceLanguage == language);

            return Results.Ok(new SavedWordStatus(existing is not null, existing?.Id));
        });
        return endpoints;
    }
}

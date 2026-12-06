using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Models;

namespace SavedWordsApi.Endpoints;

public static class CreateSavedWordEndpoint
{
    public static IEndpointRouteBuilder MapCreateSavedWordEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api/saved-words");
        api.MapPost("/", async (SaveWordRequest req, AppDbContext db) =>
        {
            var word = (req.Word ?? "").Trim();
            if (word.Length is 0 or > 100)
                return Results.BadRequest("Word must be 1-100 characters.");

            if (!UrlNormalizer.TryNormalize(req.Url, out var url))
                return Results.BadRequest("Url must be a valid http(s) address.");

            var sourceLanguage = string.IsNullOrWhiteSpace(req.SourceLanguage) ? "en" : req.SourceLanguage.Trim().ToLowerInvariant();
            if (sourceLanguage is not ("en" or "pl"))
                return Results.BadRequest("Source language must be 'en' or 'pl'.");

            var wordKey = word.ToLowerInvariant();
            var urlHash = UrlNormalizer.Hash(url);
            var existing = await db.SavedWords.FirstOrDefaultAsync(w => w.WordKey == wordKey && w.UrlHash == urlHash && w.SourceLanguage == sourceLanguage);
            if (existing is not null)
                return Results.Ok(SavedWordDto.From(existing, alreadySaved: true));

            var translation = req.Translation?.Trim();
            var context = req.Context?.Trim();
            var pageTitle = req.PageTitle?.Trim();
            var entity = new SavedWord
            {
                Word = word,
                WordKey = wordKey,
                SourceLanguage = sourceLanguage,
                Translation = string.IsNullOrEmpty(translation) ? null : translation[..Math.Min(translation.Length, 500)],
                Context = string.IsNullOrEmpty(context) ? null : context[..Math.Min(context.Length, 1000)],
                PageTitle = string.IsNullOrEmpty(pageTitle) ? null : pageTitle[..Math.Min(pageTitle.Length, 300)],
                Url = url,
                UrlHash = urlHash,
                VideoTimeSeconds = Math.Max(0, double.IsFinite(req.VideoTimeSeconds) ? req.VideoTimeSeconds : 0),
                SavedAtUtc = DateTime.UtcNow
            };

            db.SavedWords.Add(entity);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                existing = await db.SavedWords.FirstOrDefaultAsync(w => w.WordKey == wordKey && w.UrlHash == urlHash && w.SourceLanguage == sourceLanguage);
                if (existing is not null)
                    return Results.Ok(SavedWordDto.From(existing, alreadySaved: true));
                throw;
            }

            return Results.Created($"/api/saved-words/{entity.Id}", SavedWordDto.From(entity, alreadySaved: false));
        });
        return endpoints;
    }
}

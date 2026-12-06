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
            var entry = await db.SavedWords.FirstOrDefaultAsync(w => w.WordKey == wordKey && w.SourceLanguage == sourceLanguage);

            var translation = req.Translation?.Trim();
            var context = req.Context?.Trim();
            var pageTitle = req.PageTitle?.Trim();
            var occurrence = new SavedWordOccurrence
            {
                Translation = string.IsNullOrEmpty(translation) ? null : translation[..Math.Min(translation.Length, 500)],
                Context = string.IsNullOrEmpty(context) ? null : context[..Math.Min(context.Length, 1000)],
                PageTitle = string.IsNullOrEmpty(pageTitle) ? null : pageTitle[..Math.Min(pageTitle.Length, 300)],
                Url = url,
                UrlHash = urlHash,
                VideoTimeSeconds = Math.Max(0, double.IsFinite(req.VideoTimeSeconds) ? req.VideoTimeSeconds : 0),
                SavedAtUtc = DateTime.UtcNow
            };

            if (entry is null)
            {
                entry = new SavedWord { Word = word, WordKey = wordKey, SourceLanguage = sourceLanguage };
                entry.Occurrences.Add(occurrence);
                db.SavedWords.Add(entry);
                try
                {
                    await db.SaveChangesAsync();
                }
                catch (DbUpdateException)
                {
                    db.Entry(occurrence).State = EntityState.Detached;
                    db.Entry(entry).State = EntityState.Detached;
                    entry = await db.SavedWords.FirstOrDefaultAsync(w => w.WordKey == wordKey && w.SourceLanguage == sourceLanguage);
                    if (entry is null)
                        throw;
                    occurrence = NewOccurrence(req, entry.Id, url, urlHash, translation, context, pageTitle);
                    db.SavedWordOccurrences.Add(occurrence);
                    await db.SaveChangesAsync();
                }
            }
            else
            {
                occurrence.SavedWordId = entry.Id;
                db.SavedWordOccurrences.Add(occurrence);
                await db.SaveChangesAsync();
            }

            return Results.Created($"/api/saved-words/{entry.Id}/occurrences/{occurrence.Id}",
                new SaveWordResponse(entry.Id, occurrence.Id, AlreadySaved: false));
        });
        return endpoints;
    }

    private static SavedWordOccurrence NewOccurrence(
        SaveWordRequest request,
        int savedWordId,
        string url,
        string urlHash,
        string? translation,
        string? context,
        string? pageTitle) => new()
    {
        SavedWordId = savedWordId,
        Translation = string.IsNullOrEmpty(translation) ? null : translation[..Math.Min(translation.Length, 500)],
        Context = string.IsNullOrEmpty(context) ? null : context[..Math.Min(context.Length, 1000)],
        PageTitle = string.IsNullOrEmpty(pageTitle) ? null : pageTitle[..Math.Min(pageTitle.Length, 300)],
        Url = url,
        UrlHash = urlHash,
        VideoTimeSeconds = Math.Max(0, double.IsFinite(request.VideoTimeSeconds) ? request.VideoTimeSeconds : 0),
        SavedAtUtc = DateTime.UtcNow
    };
}

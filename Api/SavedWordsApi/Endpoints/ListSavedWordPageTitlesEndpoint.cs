using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;

namespace SavedWordsApi.Endpoints;

public static class ListSavedWordPageTitlesEndpoint
{
    public static IEndpointRouteBuilder MapListSavedWordPageTitlesEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api/saved-words");
        api.MapGet("/page-titles", async (string? sourceLanguage, AppDbContext db) =>
        {
            var query = db.SavedWordOccurrences.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(sourceLanguage))
            {
                var language = sourceLanguage.Trim().ToLowerInvariant();
                if (language is not ("en" or "pl"))
                    return (IResult)Results.BadRequest("Source language must be 'en' or 'pl'.");
                query = query.Where(occurrence => occurrence.SavedWord.SourceLanguage == language);
            }

            var titles = await query
                .Where(occurrence => occurrence.PageTitle != null && occurrence.PageTitle != "")
                .Select(occurrence => occurrence.PageTitle!)
                .Distinct()
                .OrderBy(title => title)
                .ToListAsync();
            return Results.Ok(titles);
        });
        return endpoints;
    }
}

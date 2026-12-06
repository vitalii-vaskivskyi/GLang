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
            var query = db.SavedWords.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(sourceLanguage))
            {
                var language = sourceLanguage.Trim().ToLowerInvariant();
                if (language is not ("en" or "pl"))
                    return (IResult)Results.BadRequest("Source language must be 'en' or 'pl'.");
                query = query.Where(word => word.SourceLanguage == language);
            }

            var titles = await query
                .Where(word => word.PageTitle != null && word.PageTitle != "")
                .Select(word => word.PageTitle!)
                .Distinct()
                .OrderBy(title => title)
                .ToListAsync();
            return Results.Ok(titles);
        });
        return endpoints;
    }
}

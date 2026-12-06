using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Models;

namespace SavedWordsApi.Endpoints;

public static class ListSavedWordsEndpoint
{
    public static IEndpointRouteBuilder MapListSavedWordsEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api/saved-words");
        api.MapGet("/", async (int? page, int? pageSize, string? search, string? sourceLanguage, string? pageTitle, AppDbContext db) =>
        {
            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 50, 1, 100);
            var query = db.SavedWords.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(sourceLanguage))
            {
                var language = sourceLanguage.Trim().ToLowerInvariant();
                if (language is not ("en" or "pl"))
                    return (IResult)Results.BadRequest("Source language must be 'en' or 'pl'.");
                query = query.Where(w => w.SourceLanguage == language);
            }
            if (!string.IsNullOrWhiteSpace(pageTitle))
                query = query.Where(w => w.PageTitle == pageTitle);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var key = search.Trim().ToLowerInvariant();
                query = query.Where(w => w.WordKey.Contains(key) ||
                    (w.Translation != null && w.Translation.Contains(key)));
            }

            var totalCount = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)size));
            var skip = (int)Math.Min((long)(currentPage - 1) * size, int.MaxValue);
            var rows = await query
                .OrderByDescending(w => w.SavedAtUtc)
                .ThenByDescending(w => w.Id)
                .Skip(skip)
                .Take(size)
                .ToListAsync();
            var items = rows.Select(w => SavedWordDto.From(w, alreadySaved: false)).ToArray();
            return Results.Ok(new PagedSavedWordsResponse(items, currentPage, size, totalCount, totalPages));
        });
        return endpoints;
    }
}

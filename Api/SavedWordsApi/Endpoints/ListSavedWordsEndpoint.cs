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
        api.MapGet("/", async (string? search, AppDbContext db) =>
        {
            var query = db.SavedWords.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var key = search.Trim().ToLowerInvariant();
                query = query.Where(w => w.WordKey.Contains(key));
            }

            var rows = await query.OrderByDescending(w => w.SavedAtUtc).Take(2000).ToListAsync();
            return rows.Select(w => SavedWordDto.From(w, alreadySaved: false));
        });
        return endpoints;
    }
}

using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Models;

namespace SavedWordsApi.Endpoints;

public static class ListSavedWordOccurrencesEndpoint
{
    public static IEndpointRouteBuilder MapListSavedWordOccurrencesEndpoint(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/saved-words/{id:int}/occurrences", async (int id, int? page, int? pageSize, AppDbContext db) =>
        {
            var exists = await db.SavedWords.AnyAsync(word => word.Id == id);
            if (!exists) return Results.NotFound();

            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 50, 1, 100);
            var query = db.SavedWordOccurrences.AsNoTracking().Where(occurrence => occurrence.SavedWordId == id);
            var totalCount = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)size));
            var skip = (int)Math.Min((long)(currentPage - 1) * size, int.MaxValue);
            var rows = await query
                .OrderByDescending(occurrence => occurrence.SavedAtUtc)
                .ThenByDescending(occurrence => occurrence.Id)
                .Skip(skip)
                .Take(size)
                .ToListAsync();
            var items = rows.Select(SavedWordOccurrenceDto.From).ToArray();
            return Results.Ok(new PagedSavedWordOccurrencesResponse(items, currentPage, size, totalCount, totalPages));
        });
        return endpoints;
    }
}

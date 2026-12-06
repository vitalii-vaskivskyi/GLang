using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;

namespace SavedWordsApi.Endpoints;

public static class DeleteSavedWordOccurrenceEndpoint
{
    public static IEndpointRouteBuilder MapDeleteSavedWordOccurrenceEndpoint(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapDelete("/api/saved-word-occurrences/{id:int}", async (int id, AppDbContext db) =>
        {
            var occurrence = await db.SavedWordOccurrences.FirstOrDefaultAsync(item => item.Id == id);
            if (occurrence is null) return Results.NotFound();

            var savedWordId = occurrence.SavedWordId;
            db.SavedWordOccurrences.Remove(occurrence);
            await db.SaveChangesAsync();

            if (!await db.SavedWordOccurrences.AnyAsync(item => item.SavedWordId == savedWordId))
            {
                var word = await db.SavedWords.FirstOrDefaultAsync(item => item.Id == savedWordId);
                if (word is not null)
                {
                    db.SavedWords.Remove(word);
                    await db.SaveChangesAsync();
                }
            }
            return Results.NoContent();
        });
        return endpoints;
    }
}

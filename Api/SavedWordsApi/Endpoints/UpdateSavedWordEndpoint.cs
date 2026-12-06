using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Models;

namespace SavedWordsApi.Endpoints;

public static class UpdateSavedWordEndpoint
{
    public static IEndpointRouteBuilder MapUpdateSavedWordEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api/saved-words");
        api.MapPut("/{id:int}", async (int id, UpdateSavedWordRequest req, AppDbContext db) =>
        {
            var word = (req.Word ?? "").Trim();
            if (word.Length is 0 or > 100)
                return Results.BadRequest("Word must be 1-100 characters.");

            var entity = await db.SavedWords.Include(w => w.Occurrences).FirstOrDefaultAsync(w => w.Id == id);
            if (entity is null)
                return Results.NotFound();

            entity.Word = word;
            entity.WordKey = word.ToLowerInvariant();

            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                return Results.Conflict("This word is already in the vocabulary for this language.");
            }

            return Results.Ok(SavedWordDto.From(entity));
        });
        return endpoints;
    }
}

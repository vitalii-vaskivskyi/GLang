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

            var entity = await db.SavedWords.FirstOrDefaultAsync(w => w.Id == id);
            if (entity is null)
                return Results.NotFound();

            var translation = req.Translation?.Trim();
            entity.Word = word;
            entity.WordKey = word.ToLowerInvariant();
            entity.Translation = string.IsNullOrEmpty(translation) ? null : translation[..Math.Min(translation.Length, 500)];
            if (req.Context is not null)
            {
                var context = req.Context.Trim();
                entity.Context = string.IsNullOrEmpty(context) ? null : context[..Math.Min(context.Length, 1000)];
            }

            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                return Results.Conflict("This word is already saved for the same page.");
            }

            return Results.Ok(SavedWordDto.From(entity, alreadySaved: false));
        });
        return endpoints;
    }
}

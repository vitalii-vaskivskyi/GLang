using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Models;

namespace SavedWordsApi.Endpoints;

public static class UpdateSavedWordOccurrenceEndpoint
{
    public static IEndpointRouteBuilder MapUpdateSavedWordOccurrenceEndpoint(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPut("/api/saved-word-occurrences/{id:int}", async (int id, UpdateSavedWordOccurrenceRequest request, AppDbContext db) =>
        {
            var occurrence = await db.SavedWordOccurrences.FirstOrDefaultAsync(item => item.Id == id);
            if (occurrence is null) return Results.NotFound();

            var translation = request.Translation?.Trim();
            var context = request.Context?.Trim();
            occurrence.Translation = string.IsNullOrEmpty(translation) ? null : translation[..Math.Min(translation.Length, 500)];
            occurrence.Context = string.IsNullOrEmpty(context) ? null : context[..Math.Min(context.Length, 1000)];
            await db.SaveChangesAsync();
            return Results.Ok(SavedWordOccurrenceDto.From(occurrence));
        });
        return endpoints;
    }
}

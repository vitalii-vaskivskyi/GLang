using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;

namespace SavedWordsApi.Endpoints;

public static class DeleteSavedWordEndpoint
{
    public static IEndpointRouteBuilder MapDeleteSavedWordEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var api = endpoints.MapGroup("/api/saved-words");
        api.MapDelete("/{id:int}", async (int id, AppDbContext db) =>
        {
            var rows = await db.SavedWords.Where(w => w.Id == id).ExecuteDeleteAsync();
            return rows == 0 ? Results.NotFound() : Results.NoContent();
        });
        return endpoints;
    }
}

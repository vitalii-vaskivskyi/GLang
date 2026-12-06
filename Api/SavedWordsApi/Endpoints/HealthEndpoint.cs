using Microsoft.AspNetCore.Routing;

namespace SavedWordsApi.Endpoints;

public static class HealthEndpoint
{
    public static IEndpointRouteBuilder MapHealthEndpoint(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/", () => "Dual Subs saved-words API is running.");
        return endpoints;
    }
}

using System.Security.Cryptography;
using System.Text;
using System.Web;

namespace SavedWordsApi;

public static class UrlNormalizer
{
    private static readonly HashSet<string> YouTubeHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"
    };

    private static readonly HashSet<string> TrackingParams = new(StringComparer.OrdinalIgnoreCase)
    {
        "fbclid", "gclid", "dclid", "msclkid", "igshid", "mc_cid", "mc_eid"
    };

    /// <summary>
    /// Makes two addresses of the same page compare equal: drops the #fragment and tracking
    /// parameters, lower-cases the host, trims a trailing slash. For YouTube only ?v= is kept,
    /// so "&amp;t=42s" or "&amp;list=..." don't create a second "page".
    /// </summary>
    public static bool TryNormalize(string? raw, out string normalized)
    {
        normalized = "";
        if (!Uri.TryCreate(raw?.Trim(), UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return false;

        var host = uri.Host.ToLowerInvariant();
        var isYouTube = YouTubeHosts.Contains(host);

        var query = HttpUtility.ParseQueryString(uri.Query);
        var kept = new List<string>();
        foreach (var key in query.AllKeys)
        {
            if (string.IsNullOrEmpty(key)) continue;
            if (isYouTube && key != "v") continue;
            if (key.StartsWith("utm_", StringComparison.OrdinalIgnoreCase) || TrackingParams.Contains(key)) continue;
            kept.Add($"{Uri.EscapeDataString(key)}={Uri.EscapeDataString(query[key] ?? "")}");
        }

        var path = uri.AbsolutePath.Length > 1 ? uri.AbsolutePath.TrimEnd('/') : uri.AbsolutePath;
        var builder = new UriBuilder(uri.Scheme, host, uri.IsDefaultPort ? -1 : uri.Port, path)
        {
            Query = string.Join("&", kept)
        };

        normalized = builder.Uri.ToString();
        return normalized.Length <= 2048;
    }

    public static string Hash(string value) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();
}

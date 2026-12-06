namespace SavedWordsApi.Models;

public class SavedWordOccurrence
{
    public int Id { get; set; }
    public int SavedWordId { get; set; }
    public SavedWord SavedWord { get; set; } = null!;
    public string? Translation { get; set; }
    public string? Context { get; set; }
    public string? PageTitle { get; set; }
    public string Url { get; set; } = "";
    public string UrlHash { get; set; } = "";
    public double VideoTimeSeconds { get; set; }
    public DateTime SavedAtUtc { get; set; }
}

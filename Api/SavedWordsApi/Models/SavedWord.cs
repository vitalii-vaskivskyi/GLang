namespace SavedWordsApi.Models;

public class SavedWord
{
    public int Id { get; set; }

    /// <summary>The word as it was clicked (trimmed).</summary>
    public string Word { get; set; } = "";

    /// <summary>Lower-cased word, used to tell "Word" and "word" apart from other words.</summary>
    public string WordKey { get; set; } = "";

    /// <summary>Language of the saved subtitle word: English (en) or Polish (pl).</summary>
    public string SourceLanguage { get; set; } = "en";

    public string? Translation { get; set; }

    /// <summary>The subtitle phrase in which the saved word appeared.</summary>
    public string? Context { get; set; }

    /// <summary>Title of the page where the word was captured.</summary>
    public string? PageTitle { get; set; }

    /// <summary>Normalized address of the page where the word was captured.</summary>
    public string Url { get; set; } = "";

    /// <summary>SHA-256 of <see cref="Url"/>; lets the database enforce "one word per page".</summary>
    public string UrlHash { get; set; } = "";

    /// <summary>Position in the video, in seconds, at the moment the word was saved.</summary>
    public double VideoTimeSeconds { get; set; }

    /// <summary>When the word was saved (UTC).</summary>
    public DateTime SavedAtUtc { get; set; }
}

namespace SavedWordsApi.Models;

public class SavedWord
{
    public int Id { get; set; }

    /// <summary>The shared vocabulary word (trimmed).</summary>
    public string Word { get; set; } = "";

    /// <summary>Lower-cased word, used to tell "Word" and "word" apart from other words.</summary>
    public string WordKey { get; set; } = "";

    /// <summary>Language of the saved subtitle word: English (en) or Polish (pl).</summary>
    public string SourceLanguage { get; set; } = "en";

    public ICollection<SavedWordOccurrence> Occurrences { get; set; } = new List<SavedWordOccurrence>();
}

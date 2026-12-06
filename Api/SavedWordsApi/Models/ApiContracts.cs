namespace SavedWordsApi.Models;

public record SaveWordRequest(string? Word, string? Translation, string? PageTitle, string? Url, double VideoTimeSeconds, string? Context = null);

public record UpdateSavedWordRequest(string? Word, string? Translation, string? Context = null);

public record TranslateRequest(string? Text, string? Target);

public record TranslateResponse(string TranslatedText);

public record SavedWordStatus(bool AlreadySaved, int? Id);

public record SavedWordDto(
    int Id,
    string Word,
    string? Translation,
    string? Context,
    string? PageTitle,
    string Url,
    double VideoTimeSeconds,
    DateTime SavedAtUtc,
    bool AlreadySaved)
{
    public static SavedWordDto From(SavedWord w, bool alreadySaved) => new(
        w.Id,
        w.Word,
        w.Translation,
        w.Context,
        w.PageTitle,
        w.Url,
        w.VideoTimeSeconds,
        DateTime.SpecifyKind(w.SavedAtUtc, DateTimeKind.Utc),
        alreadySaved);
}

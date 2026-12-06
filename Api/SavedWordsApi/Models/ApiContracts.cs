namespace SavedWordsApi.Models;

public record SaveWordRequest(string? Word, string? Translation, string? PageTitle, string? Url, double VideoTimeSeconds, string? Context = null, string? SourceLanguage = null);

public record UpdateSavedWordRequest(string? Word, string? Translation, string? Context = null);

public record UpdateSavedWordOccurrenceRequest(string? Translation, string? Context);

public record TranslateRequest(string? Text, string? Target, string? Source = null);

public record TranslateResponse(string TranslatedText);

public record SavedWordStatus(bool AlreadySaved, int? Id, int? OccurrenceId);

public record SaveWordResponse(int Id, int OccurrenceId, bool AlreadySaved);

public record SavedWordOccurrenceDto(
    int Id,
    string? Translation,
    string? Context,
    string? PageTitle,
    string Url,
    double VideoTimeSeconds,
    DateTime SavedAtUtc)
{
    public static SavedWordOccurrenceDto From(SavedWordOccurrence occurrence) => new(
        occurrence.Id,
        occurrence.Translation,
        occurrence.Context,
        occurrence.PageTitle,
        occurrence.Url,
        occurrence.VideoTimeSeconds,
        DateTime.SpecifyKind(occurrence.SavedAtUtc, DateTimeKind.Utc));
}

public record SavedWordDto(
    int Id,
    string Word,
    string SourceLanguage,
    int OccurrenceCount,
    DateTime LastSavedAtUtc,
    SavedWordOccurrenceDto? LatestOccurrence,
    IReadOnlyList<SavedWordOccurrenceDto> Occurrences)
{
    public static SavedWordDto From(SavedWord word) => new(
        word.Id,
        word.Word,
        word.SourceLanguage,
        word.Occurrences.Count,
        DateTime.SpecifyKind(word.Occurrences.Select(occurrence => occurrence.SavedAtUtc).DefaultIfEmpty(DateTime.MinValue).Max(), DateTimeKind.Utc),
        word.Occurrences
            .OrderByDescending(occurrence => occurrence.SavedAtUtc)
            .ThenByDescending(occurrence => occurrence.Id)
            .Select(SavedWordOccurrenceDto.From)
            .FirstOrDefault(),
        word.Occurrences
            .OrderByDescending(occurrence => occurrence.SavedAtUtc)
            .ThenByDescending(occurrence => occurrence.Id)
            .Select(SavedWordOccurrenceDto.From)
            .ToArray());
}

public record PagedSavedWordsResponse(
    IReadOnlyList<SavedWordDto> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

public record PagedSavedWordOccurrencesResponse(
    IReadOnlyList<SavedWordOccurrenceDto> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

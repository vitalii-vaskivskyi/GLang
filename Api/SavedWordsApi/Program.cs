using Microsoft.EntityFrameworkCore;
using SavedWordsApi;
using SavedWordsApi.Data;
using SavedWordsApi.Models;
using SavedWordsApi.Translation;
using System.Diagnostics;
using System.Text;

Console.OutputEncoding = Encoding.UTF8;
Console.InputEncoding = Encoding.UTF8;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Default")));

var translationModelDirectory = builder.Configuration["Translation:ModelDirectory"];
if (string.IsNullOrWhiteSpace(translationModelDirectory))
{
    var localApplicationData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    translationModelDirectory = string.IsNullOrEmpty(localApplicationData)
        ? Path.Combine(builder.Environment.ContentRootPath, "models", "en-uk-int8")
        : Path.Combine(localApplicationData, "DualSubs", "Translation", "en-uk-int8");
}
builder.Services.AddSingleton<ITranslationService>(_ => new MarianOnnxTranslator(translationModelDirectory));

// Local development server used by a browser extension: allow any caller.
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

// Apply schema changes at startup for the local development database.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
}

app.UseCors();

app.MapGet("/", () => "Dual Subs saved-words API is running.");

app.MapPost("/api/translate", (TranslateRequest req, ITranslationService translator, ILogger<Program> logger) =>
{
    var stopwatch = Stopwatch.StartNew();
    var text = (req.Text ?? "").Trim();
    string translatedText = null;
    try
    {
        if (text.Length == 0)
            return Results.BadRequest("Text is required.");
        if (text.Length > 2000)
            return Results.BadRequest("Text must be 2000 characters or fewer.");
        if (!string.Equals(req.Target, "uk", StringComparison.OrdinalIgnoreCase))
            return Results.BadRequest("This translation prototype supports English to Ukrainian only (target: uk).");

        translatedText = translator.TranslateEnglishToUkrainian(text);

        return Results.Ok(new TranslateResponse(translatedText));
    }
    catch (TranslationModelUnavailableException ex)
    {
        return Results.Problem(
            statusCode: StatusCodes.Status503ServiceUnavailable,
            title: "Translation model is not installed",
            detail: ex.Message);
    }
    catch (ArgumentException ex)
    {
        return Results.BadRequest(ex.Message);
    }
    finally
    {
        logger.LogInformation(
            "POST /api/translate handled in {ElapsedMilliseconds} ms.\n{OriginalText} => {TranslatedText}",
            stopwatch.Elapsed.TotalMilliseconds, text, translatedText);
    }
});

var api = app.MapGroup("/api/saved-words");

// Save a word. One row per (word, page): saving the same word from another page/site creates a new row.
api.MapPost("/", async (SaveWordRequest req, AppDbContext db) =>
{
    var word = (req.Word ?? "").Trim();
    if (word.Length is 0 or > 100)
        return Results.BadRequest("Word must be 1-100 characters.");

    if (!UrlNormalizer.TryNormalize(req.Url, out var url))
        return Results.BadRequest("Url must be a valid http(s) address.");

    var wordKey = word.ToLowerInvariant();
    var urlHash = UrlNormalizer.Hash(url);

    var existing = await db.SavedWords.FirstOrDefaultAsync(w => w.WordKey == wordKey && w.UrlHash == urlHash);
    if (existing is not null)
        return Results.Ok(SavedWordDto.From(existing, alreadySaved: true));

    var translation = req.Translation?.Trim();
    var pageTitle = req.PageTitle?.Trim();
    var entity = new SavedWord
    {
        Word = word,
        WordKey = wordKey,
        Translation = string.IsNullOrEmpty(translation) ? null : translation[..Math.Min(translation.Length, 500)],
        PageTitle = string.IsNullOrEmpty(pageTitle) ? null : pageTitle[..Math.Min(pageTitle.Length, 300)],
        Url = url,
        UrlHash = urlHash,
        VideoTimeSeconds = Math.Max(0, double.IsFinite(req.VideoTimeSeconds) ? req.VideoTimeSeconds : 0),
        SavedAtUtc = DateTime.UtcNow
    };

    db.SavedWords.Add(entity);
    try
    {
        await db.SaveChangesAsync();
    }
    catch (DbUpdateException)
    {
        // Two identical requests raced: the unique index let one through.
        existing = await db.SavedWords.FirstOrDefaultAsync(w => w.WordKey == wordKey && w.UrlHash == urlHash);
        if (existing is not null) return Results.Ok(SavedWordDto.From(existing, alreadySaved: true));
        throw;
    }

    return Results.Created($"/api/saved-words/{entity.Id}", SavedWordDto.From(entity, alreadySaved: false));
});

// Check whether a word is already saved for the current page.
api.MapGet("/status", async (string? word, string? url, AppDbContext db) =>
{
    var normalizedWord = (word ?? "").Trim().ToLowerInvariant();
    if (normalizedWord.Length is 0 or > 100)
        return Results.BadRequest("Word must be 1-100 characters.");

    if (!UrlNormalizer.TryNormalize(url, out var normalizedUrl))
        return Results.BadRequest("Url must be a valid http(s) address.");

    var urlHash = UrlNormalizer.Hash(normalizedUrl);
    var existing = await db.SavedWords.AsNoTracking()
        .FirstOrDefaultAsync(w => w.WordKey == normalizedWord && w.UrlHash == urlHash);

    return Results.Ok(new SavedWordStatus(existing is not null, existing?.Id));
});

// List saved words, newest first. Optional ?search= matches part of the word.
api.MapGet("/", async (string? search, AppDbContext db) =>
{
    var query = db.SavedWords.AsNoTracking();
    if (!string.IsNullOrWhiteSpace(search))
    {
        var key = search.Trim().ToLowerInvariant();
        query = query.Where(w => w.WordKey.Contains(key));
    }

    var rows = await query.OrderByDescending(w => w.SavedAtUtc).Take(2000).ToListAsync();
    return rows.Select(w => SavedWordDto.From(w, alreadySaved: false));
});

api.MapDelete("/{id:int}", async (int id, AppDbContext db) =>
{
    var rows = await db.SavedWords.Where(w => w.Id == id).ExecuteDeleteAsync();
    return rows == 0 ? Results.NotFound() : Results.NoContent();
});

app.Run();

public record SaveWordRequest(string? Word, string? Translation, string? PageTitle, string? Url, double VideoTimeSeconds);

public record TranslateRequest(string? Text, string? Target);

public record TranslateResponse(string TranslatedText);

public record SavedWordStatus(bool AlreadySaved, int? Id);

public record SavedWordDto(
    int Id,
    string Word,
    string? Translation,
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
        w.PageTitle,
        w.Url,
        w.VideoTimeSeconds,
        DateTime.SpecifyKind(w.SavedAtUtc, DateTimeKind.Utc),
        alreadySaved);
}

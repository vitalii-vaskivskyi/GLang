using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Data;
using SavedWordsApi.Endpoints;
using SavedWordsApi.Translation;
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
        ? Path.Combine(builder.Environment.ContentRootPath, "models", "quickmt-en-uk")
        : Path.Combine(localApplicationData, "DualSubs", "Translation", "quickmt-en-uk");
}
var translationPythonExecutable = builder.Configuration["Translation:PythonExecutable"];
if (string.IsNullOrWhiteSpace(translationPythonExecutable))
{
    var localApplicationData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    translationPythonExecutable = string.IsNullOrEmpty(localApplicationData)
        ? "python"
        : Path.Combine(localApplicationData, "DualSubs", "quickmt-runtime", "Scripts", "python.exe");
}
builder.Services.AddSingleton<ITranslationService>(_ =>
    new QuickMtTranslator(translationModelDirectory, translationPythonExecutable,
        Path.Combine(AppContext.BaseDirectory, "Translation", "quickmt_worker.py")));

builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy => policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
}

app.UseCors();

app.MapHealthEndpoint();
app.MapTranslateEndpoint();
app.MapCreateSavedWordEndpoint();
app.MapGetSavedWordStatusEndpoint();
app.MapListSavedWordsEndpoint();
app.MapListSavedWordPageTitlesEndpoint();
app.MapListSavedWordOccurrencesEndpoint();
app.MapDeleteSavedWordOccurrenceEndpoint();
app.MapUpdateSavedWordOccurrenceEndpoint();
app.MapUpdateSavedWordEndpoint();
app.MapDeleteSavedWordEndpoint();

app.Run();

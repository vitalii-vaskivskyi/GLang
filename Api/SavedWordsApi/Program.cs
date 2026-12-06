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
        ? Path.Combine(builder.Environment.ContentRootPath, "models", "en-uk-int8")
        : Path.Combine(localApplicationData, "DualSubs", "Translation", "en-uk-int8");
}
builder.Services.AddSingleton<ITranslationService>(_ => new MarianOnnxTranslator(translationModelDirectory));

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
app.MapUpdateSavedWordEndpoint();
app.MapDeleteSavedWordEndpoint();

app.Run();

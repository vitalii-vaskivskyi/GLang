using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SavedWordsApi.Data;

namespace SavedWordsApi.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261206210000_AddSavedWordSourceLanguage")]
public sealed partial class AddSavedWordSourceLanguage : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_SavedWords_WordKey_UrlHash",
            table: "SavedWords");

        migrationBuilder.AddColumn<string>(
            name: "SourceLanguage",
            table: "SavedWords",
            type: "nvarchar(2)",
            maxLength: 2,
            nullable: false,
            defaultValue: "en");

        migrationBuilder.CreateIndex(
            name: "IX_SavedWords_WordKey_UrlHash_SourceLanguage",
            table: "SavedWords",
            columns: new[] { "WordKey", "UrlHash", "SourceLanguage" },
            unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_SavedWords_WordKey_UrlHash_SourceLanguage",
            table: "SavedWords");

        migrationBuilder.DropColumn(
            name: "SourceLanguage",
            table: "SavedWords");

        migrationBuilder.CreateIndex(
            name: "IX_SavedWords_WordKey_UrlHash",
            table: "SavedWords",
            columns: new[] { "WordKey", "UrlHash" },
            unique: true);
    }
}

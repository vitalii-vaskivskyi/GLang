using Microsoft.EntityFrameworkCore.Migrations;

namespace SavedWordsApi.Migrations;

public sealed partial class GroupSavedWordOccurrences : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "SavedWords");

        migrationBuilder.CreateTable(
            name: "SavedWords",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                Word = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                WordKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                SourceLanguage = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false, defaultValue: "en")
            },
            constraints: table => table.PrimaryKey("PK_SavedWords", x => x.Id));

        migrationBuilder.CreateTable(
            name: "SavedWordOccurrences",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                SavedWordId = table.Column<int>(type: "int", nullable: false),
                Translation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                Context = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                PageTitle = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                Url = table.Column<string>(type: "nvarchar(2048)", maxLength: 2048, nullable: false),
                UrlHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                VideoTimeSeconds = table.Column<double>(type: "float", nullable: false),
                SavedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_SavedWordOccurrences", x => x.Id);
                table.ForeignKey("FK_SavedWordOccurrences_SavedWords_SavedWordId", x => x.SavedWordId, "SavedWords", "Id", onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(name: "IX_SavedWords_WordKey_SourceLanguage", table: "SavedWords", columns: new[] { "WordKey", "SourceLanguage" }, unique: true);
        migrationBuilder.CreateIndex(name: "IX_SavedWordOccurrences_PageTitle", table: "SavedWordOccurrences", column: "PageTitle");
        migrationBuilder.CreateIndex(name: "IX_SavedWordOccurrences_SavedWordId_SavedAtUtc", table: "SavedWordOccurrences", columns: new[] { "SavedWordId", "SavedAtUtc" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "SavedWordOccurrences");
        migrationBuilder.DropTable(name: "SavedWords");
        migrationBuilder.CreateTable(name: "SavedWords", columns: table => new
        {
            Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
            Word = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
            WordKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
            Translation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
            Context = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
            PageTitle = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
            Url = table.Column<string>(type: "nvarchar(2048)", maxLength: 2048, nullable: false),
            UrlHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
            VideoTimeSeconds = table.Column<double>(type: "float", nullable: false),
            SavedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
            SourceLanguage = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false, defaultValue: "en")
        }, constraints: table => table.PrimaryKey("PK_SavedWords", x => x.Id));
        migrationBuilder.CreateIndex(name: "IX_SavedWords_SavedAtUtc", table: "SavedWords", column: "SavedAtUtc");
        migrationBuilder.CreateIndex(name: "IX_SavedWords_WordKey_UrlHash_SourceLanguage", table: "SavedWords", columns: new[] { "WordKey", "UrlHash", "SourceLanguage" }, unique: true);
    }
}

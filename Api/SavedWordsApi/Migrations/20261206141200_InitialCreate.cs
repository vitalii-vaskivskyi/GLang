using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SavedWordsApi.Data;

namespace SavedWordsApi.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261206141200_InitialCreate")]
public sealed partial class InitialCreate : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "SavedWords",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("SqlServer:Identity", "1, 1"),
                Word = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                WordKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                Translation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                PageTitle = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                Url = table.Column<string>(type: "nvarchar(2048)", maxLength: 2048, nullable: false),
                UrlHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                VideoTimeSeconds = table.Column<double>(type: "float", nullable: false),
                SavedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_SavedWords", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_SavedWords_SavedAtUtc",
            table: "SavedWords",
            column: "SavedAtUtc");

        migrationBuilder.CreateIndex(
            name: "IX_SavedWords_WordKey_UrlHash",
            table: "SavedWords",
            columns: new[] { "WordKey", "UrlHash" },
            unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "SavedWords");
    }
}

using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Models;

namespace SavedWordsApi.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<SavedWord> SavedWords => Set<SavedWord>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SavedWord>(e =>
        {
            e.Property(x => x.Word).HasMaxLength(100).IsRequired();
            e.Property(x => x.WordKey).HasMaxLength(100).IsRequired();
            e.Property(x => x.SourceLanguage).HasMaxLength(2).HasDefaultValue("en").IsRequired();
            e.Property(x => x.Translation).HasMaxLength(500);
            e.Property(x => x.Context).HasMaxLength(1000);
            e.Property(x => x.PageTitle).HasMaxLength(300);
            e.Property(x => x.Url).HasMaxLength(2048).IsRequired();
            e.Property(x => x.UrlHash).HasMaxLength(64).IsFixedLength().IsUnicode(false).IsRequired();

            // The same word may be saved many times, but only once per page.
            // Saving it from another site/page creates another row.
            e.HasIndex(x => new { x.WordKey, x.UrlHash, x.SourceLanguage }).IsUnique();
            e.HasIndex(x => x.SavedAtUtc);
        });
    }
}

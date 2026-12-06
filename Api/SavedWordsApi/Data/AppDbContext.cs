using Microsoft.EntityFrameworkCore;
using SavedWordsApi.Models;

namespace SavedWordsApi.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<SavedWord> SavedWords => Set<SavedWord>();
    public DbSet<SavedWordOccurrence> SavedWordOccurrences => Set<SavedWordOccurrence>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SavedWord>(e =>
        {
            e.Property(x => x.Word).HasMaxLength(100).IsRequired();
            e.Property(x => x.WordKey).HasMaxLength(100).IsRequired();
            e.Property(x => x.SourceLanguage).HasMaxLength(2).HasDefaultValue("en").IsRequired();
            e.HasIndex(x => new { x.WordKey, x.SourceLanguage }).IsUnique();
        });

        modelBuilder.Entity<SavedWordOccurrence>(e =>
        {
            e.Property(x => x.Translation).HasMaxLength(500);
            e.Property(x => x.Context).HasMaxLength(1000);
            e.Property(x => x.PageTitle).HasMaxLength(300);
            e.Property(x => x.Url).HasMaxLength(2048).IsRequired();
            e.Property(x => x.UrlHash).HasMaxLength(64).IsFixedLength().IsUnicode(false).IsRequired();
            e.HasIndex(x => new { x.SavedWordId, x.SavedAtUtc });
            e.HasIndex(x => x.PageTitle);
            e.HasOne(x => x.SavedWord)
                .WithMany(x => x.Occurrences)
                .HasForeignKey(x => x.SavedWordId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}

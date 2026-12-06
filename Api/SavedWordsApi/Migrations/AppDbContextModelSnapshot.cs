using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using SavedWordsApi.Data;

namespace SavedWordsApi.Migrations;

[DbContext(typeof(AppDbContext))]
public sealed class AppDbContextModelSnapshot : ModelSnapshot
{
    public static void Build(ModelBuilder modelBuilder) => new AppDbContextModelSnapshot().BuildModel(modelBuilder);

    protected override void BuildModel(ModelBuilder modelBuilder)
    {
        modelBuilder
            .HasAnnotation("ProductVersion", "10.0.0")
            .HasAnnotation("Relational:MaxIdentifierLength", 128);

        modelBuilder.Entity("SavedWordsApi.Models.SavedWord", b =>
        {
            b.Property<int>("Id")
                .ValueGeneratedOnAdd()
                .HasColumnType("int")
                .HasAnnotation("SqlServer:ValueGenerationStrategy", SqlServerValueGenerationStrategy.IdentityColumn);

            b.Property<string>("SourceLanguage")
                .IsRequired()
                .HasMaxLength(2)
                .HasDefaultValue("en")
                .HasColumnType("nvarchar(2)");

            b.Property<string>("Word")
                .IsRequired()
                .HasMaxLength(100)
                .HasColumnType("nvarchar(100)");

            b.Property<string>("WordKey")
                .IsRequired()
                .HasMaxLength(100)
                .HasColumnType("nvarchar(100)");

            b.HasKey("Id");

            b.HasIndex("WordKey", "SourceLanguage")
                .IsUnique();

            b.ToTable("SavedWords");
        });

        modelBuilder.Entity("SavedWordsApi.Models.SavedWordOccurrence", b =>
        {
            b.Property<int>("Id").ValueGeneratedOnAdd().HasColumnType("int")
                .HasAnnotation("SqlServer:ValueGenerationStrategy", SqlServerValueGenerationStrategy.IdentityColumn);
            b.Property<string>("Context").HasMaxLength(1000).HasColumnType("nvarchar(1000)");
            b.Property<string>("PageTitle").HasMaxLength(300).HasColumnType("nvarchar(300)");
            b.Property<DateTime>("SavedAtUtc").HasColumnType("datetime2");
            b.Property<int>("SavedWordId").HasColumnType("int");
            b.Property<string>("Translation").HasMaxLength(500).HasColumnType("nvarchar(500)");
            b.Property<string>("Url").IsRequired().HasMaxLength(2048).HasColumnType("nvarchar(2048)");
            b.Property<string>("UrlHash").IsRequired().IsFixedLength().IsUnicode(false).HasMaxLength(64).HasColumnType("char(64)");
            b.Property<double>("VideoTimeSeconds").HasColumnType("float");
            b.HasKey("Id");
            b.HasIndex("PageTitle");
            b.HasIndex("SavedWordId", "SavedAtUtc");
            b.ToTable("SavedWordOccurrences");
        });

        modelBuilder.Entity("SavedWordsApi.Models.SavedWordOccurrence", b =>
        {
            b.HasOne("SavedWordsApi.Models.SavedWord", "SavedWord")
                .WithMany("Occurrences").HasForeignKey("SavedWordId").OnDelete(DeleteBehavior.Cascade).IsRequired();
            b.Navigation("SavedWord");
        });

        modelBuilder.Entity("SavedWordsApi.Models.SavedWord", b => b.Navigation("Occurrences"));
    }
}

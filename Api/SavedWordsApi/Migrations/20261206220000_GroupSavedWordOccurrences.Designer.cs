using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SavedWordsApi.Data;

namespace SavedWordsApi.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261206220000_GroupSavedWordOccurrences")]
public sealed partial class GroupSavedWordOccurrences
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AppDbContextModelSnapshot.Build(modelBuilder);
}

namespace ShopIntent.Api;

public class AppDbContext(DbContextOptions<AppDbContext> options) : IdentityDbContext<ApplicationUser>(options)
{
    public DbSet<UploadBatch> Batches => Set<UploadBatch>();
    public DbSet<SessionPrediction> Sessions => Set<SessionPrediction>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<PasswordResetCode> ResetCodes => Set<PasswordResetCode>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        b.Entity<UploadBatch>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.UploadedAt });
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Sessions).WithOne(s => s.Batch!).HasForeignKey(s => s.BatchId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SessionPrediction>(e =>
        {
            e.HasIndex(x => new { x.BatchId, x.Probability });
            e.HasIndex(x => new { x.BatchId, x.Month });
            e.HasIndex(x => new { x.BatchId, x.SessionId });
        });

        b.Entity<RefreshToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<PasswordResetCode>(e =>
        {
            e.HasIndex(x => x.UserId);
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

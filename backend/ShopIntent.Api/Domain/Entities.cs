namespace ShopIntent.Api;

public class ApplicationUser : IdentityUser
{
    [MaxLength(100)] public string FullName { get; set; } = "";
    [MaxLength(100)] public string StoreName { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class UploadBatch
{
    public int Id { get; set; }
    public string? UserId { get; set; } // null = Sample (shared across all users)
    [MaxLength(260)] public string FileName { get; set; } = "";
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
    public bool IsSample { get; set; }
    [MaxLength(60)] public string ModelName { get; set; } = "";
    [MaxLength(20)] public string ModelVersion { get; set; } = "";
    public double Threshold { get; set; }
    public int RowCount { get; set; }
    public string HeadersJson { get; set; } = "[]";
    public string WarningsJson { get; set; } = "[]";
    public List<SessionPrediction> Sessions { get; set; } = new();
}

public class SessionPrediction
{
    public long Id { get; set; }
    public int BatchId { get; set; }
    public UploadBatch? Batch { get; set; }
    [MaxLength(64)] public string SessionId { get; set; } = "";
    public DateTime? Date { get; set; } // null in Sample
    [MaxLength(10)] public string Month { get; set; } = "";
    [MaxLength(24)] public string VisitorType { get; set; } = "";
    public bool Weekend { get; set; }
    public double Probability { get; set; }
    public bool WillBuy { get; set; }
    [MaxLength(8)] public string Segment { get; set; } = "";
    public bool? ActualRevenue { get; set; } // Sample only
    public string RawJson { get; set; } = "[]";
}

public class RefreshToken
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    [MaxLength(64)] public string TokenHash { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    [MaxLength(64)] public string? ReplacedByHash { get; set; }
    public bool RememberMe { get; set; }
}

public class PasswordResetCode
{
    public long Id { get; set; }
    public string UserId { get; set; } = "";
    [MaxLength(64)] public string CodeHash { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public int Attempts { get; set; }
    public DateTime? ConsumedAt { get; set; }
}

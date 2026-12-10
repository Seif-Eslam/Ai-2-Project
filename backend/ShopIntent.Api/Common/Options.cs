namespace ShopIntent.Api;

public class JwtOptions
{
    public string Issuer { get; set; } = "ShopIntent";
    public string Audience { get; set; } = "ShopIntent.Web";
    public string Key { get; set; } = "";
    public int AccessMinutes { get; set; } = 30;
    public int RefreshDaysRemember { get; set; } = 30;
    public int RefreshHoursSession { get; set; } = 24;
}

public class MlOptions
{
    public string BaseUrl { get; set; } = "http://127.0.0.1:8000";
    public string ApiKey { get; set; } = "";
    public int ChunkSize { get; set; } = 500;
    public int TimeoutSeconds { get; set; } = 90;
}

public class UploadOptions
{
    public int MaxRows { get; set; } = 10000;
    public int MaxFileMb { get; set; } = 10;
    public int MaxReportedErrors { get; set; } = 100;
    public int KeepBatchesPerUser { get; set; } = 5;
}

public class EmailOptions
{
    public string Provider { get; set; } = "Console";
    public string Host { get; set; } = "smtp.gmail.com";
    public int Port { get; set; } = 587;
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public string From { get; set; } = "";
    public string FromName { get; set; } = "ShopIntent";
}

public class AuthOptions
{
    public int ResetCodeMinutes { get; set; } = 10;
    public int ResendCooldownSeconds { get; set; } = 60;
    public int MaxCodeAttempts { get; set; } = 5;
    public string CodePepper { get; set; } = "";
    public bool ExposeResetCode { get; set; } = false;
}

public class SpecialDayOptions
{
    public string[] Dates { get; set; } = [];
    public int PeakDaysBefore { get; set; } = 6;
    public int HalfWidthDays { get; set; } = 5;
}

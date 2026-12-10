namespace ShopIntent.Api;

public class RegisterRequest
{
    [Required, StringLength(100, MinimumLength = 2)] public string FullName { get; set; } = "";
    [Required, StringLength(100, MinimumLength = 2)] public string StoreName { get; set; } = "";
    [Required, EmailAddress, StringLength(254)] public string Email { get; set; } = "";
    [Required, StringLength(128, MinimumLength = 8)] public string Password { get; set; } = "";
    public bool AcceptTerms { get; set; }
}

public class LoginRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required, StringLength(128)] public string Password { get; set; } = "";
    public bool RememberMe { get; set; }
}

public class RefreshRequest
{
    [Required] public string RefreshToken { get; set; } = "";
}

public class ForgotRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
}

public class VerifyRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required, RegularExpression(@"^\d{6}$")] public string Code { get; set; } = "";
}

public class ResetRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required] public string ResetToken { get; set; } = "";
    [Required, StringLength(128, MinimumLength = 8)] public string NewPassword { get; set; } = "";
    [Required] public string ConfirmPassword { get; set; } = "";
}

public record UserDto(string Id, string FullName, string StoreName, string Email);
public record AuthResponse(string AccessToken, DateTime AccessExpiresAt, string RefreshToken, DateTime RefreshExpiresAt, UserDto User);
public record ForgotResponse(string Message, int ResendAfterSeconds, int ExpiresInSeconds, string? DevCode);

namespace ShopIntent.Api;

public class PasswordRulesValidator : IPasswordValidator<ApplicationUser>
{
    public Task<IdentityResult> ValidateAsync(UserManager<ApplicationUser> manager, ApplicationUser user, string? password)
    {
        var p = password ?? "";
        var errors = new List<IdentityError>();
        if (p.Length < 8)
            errors.Add(new IdentityError { Code = "PasswordTooShort", Description = "At least 8 characters long." });
        if (!p.Any(char.IsUpper))
            errors.Add(new IdentityError { Code = "PasswordNoUpper", Description = "Contains an uppercase letter." });
        if (!p.Any(c => char.IsDigit(c) || (!char.IsLetterOrDigit(c) && !char.IsWhiteSpace(c))))
            errors.Add(new IdentityError { Code = "PasswordNoDigitOrSymbol", Description = "Includes at least one number or symbol." });
        return Task.FromResult(errors.Count == 0 ? IdentityResult.Success : IdentityResult.Failed(errors.ToArray()));
    }
}

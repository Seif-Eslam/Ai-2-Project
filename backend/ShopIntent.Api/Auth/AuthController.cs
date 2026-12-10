namespace ShopIntent.Api;

[ApiController, Route("api/auth"), EnableRateLimiting("auth")]
public class AuthController(UserManager<ApplicationUser> um, TokenService tokens, ResetCodeService resets) : ControllerBase
{
    static ObjectResult InvalidCredentials() =>
        Problems.Make(401, "invalid_credentials", "Email or password is incorrect.");

    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterRequest r, CancellationToken ct)
    {
        if (!r.AcceptTerms)
            return Problems.Make(400, "terms_not_accepted", "You must accept the Terms of Service and Privacy Policy.");

        var email = r.Email.Trim().ToLowerInvariant();
        var user = new ApplicationUser
        {
            UserName = email,
            Email = email,
            FullName = r.FullName.Trim(),
            StoreName = r.StoreName.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        var res = await um.CreateAsync(user, r.Password);
        if (!res.Succeeded)
        {
            if (res.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName"))
                return Problems.Make(409, "email_taken", "An account with this email already exists.");
            return Problems.Make(
                400,
                "weak_password",
                "Password does not meet the requirements.",
                null,
                res.Errors.Select(e => new { e.Code, e.Description }).ToList());
        }

        return StatusCode(201, await tokens.IssueAsync(user, remember: false, ct));
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest r, CancellationToken ct)
    {
        var user = await um.FindByEmailAsync(r.Email.Trim().ToLowerInvariant());
        if (user is null) return InvalidCredentials();

        if (await um.IsLockedOutAsync(user))
            return Problems.Make(423, "account_locked", "Too many failed attempts. Try again in a few minutes.");

        if (!await um.CheckPasswordAsync(user, r.Password))
        {
            await um.AccessFailedAsync(user);
            return InvalidCredentials();
        }

        await um.ResetAccessFailedCountAsync(user);
        return Ok(await tokens.IssueAsync(user, r.RememberMe, ct));
    }

    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh(RefreshRequest r, CancellationToken ct)
    {
        var res = await tokens.RefreshAsync(r.RefreshToken, ct);
        return res is null
            ? Problems.Make(401, "invalid_refresh_token", "Session expired. Sign in again.")
            : Ok(res);
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(RefreshRequest r, CancellationToken ct)
    {
        await tokens.RevokeAsync(r.RefreshToken, ct);
        return NoContent();
    }

    [Authorize, HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var id = User.FindFirstValue("sub");
        var u = id is null ? null : await um.FindByIdAsync(id);
        return u is null
            ? Problems.Make(401, "unauthorized", "Not signed in.")
            : Ok(new UserDto(u.Id, u.FullName, u.StoreName, u.Email ?? ""));
    }

    [HttpPost("forgot-password")]
    public async Task<IActionResult> Forgot(ForgotRequest r, CancellationToken ct) =>
        Ok(await resets.RequestAsync(r.Email, ct));

    [HttpPost("verify-reset-code")]
    public async Task<IActionResult> Verify(VerifyRequest r, CancellationToken ct)
    {
        var (token, error) = await resets.VerifyAsync(r.Email, r.Code, ct);
        return error ?? Ok(new { resetToken = token });
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> Reset(ResetRequest r, CancellationToken ct)
    {
        if (r.NewPassword != r.ConfirmPassword)
            return Problems.Make(400, "password_mismatch", "Passwords do not match.");

        var user = await um.FindByEmailAsync(r.Email.Trim().ToLowerInvariant());
        if (user is null)
            return Problems.Make(400, "reset_token_invalid", "The reset session expired. Request a new code.");

        var res = await um.ResetPasswordAsync(user, r.ResetToken, r.NewPassword);
        if (!res.Succeeded)
        {
            if (res.Errors.Any(e => e.Code == "InvalidToken"))
                return Problems.Make(400, "reset_token_invalid", "The reset session expired. Request a new code.");
            return Problems.Make(
                400,
                "weak_password",
                "Password does not meet the requirements.",
                null,
                res.Errors.Select(e => new { e.Code, e.Description }).ToList());
        }

        await tokens.RevokeAllAsync(user.Id, ct);
        await um.ResetAccessFailedCountAsync(user);
        await um.SetLockoutEndDateAsync(user, null);
        return Ok(new { message = "Password updated. Sign in with your new password." });
    }
}

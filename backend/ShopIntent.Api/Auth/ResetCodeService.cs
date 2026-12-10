namespace ShopIntent.Api;

public class ResetCodeService(
    AppDbContext db,
    UserManager<ApplicationUser> um,
    IMailer mailer,
    IMemoryCache cache,
    IOptions<AuthOptions> opt,
    ILogger<ResetCodeService> log)
{
    readonly AuthOptions o = opt.Value;

    string CodeHash(string userId, string code)
    {
        using var h = new HMACSHA256(Encoding.UTF8.GetBytes(o.CodePepper));
        return Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes($"{userId}:{code}")));
    }

    public async Task<ForgotResponse> RequestAsync(string email, CancellationToken ct)
    {
        email = email.Trim().ToLowerInvariant();
        string? devCode = null;
        var key = $"forgot:{email}";

        if (!cache.TryGetValue(key, out _))
        {
            cache.Set(key, true, TimeSpan.FromSeconds(o.ResendCooldownSeconds));
            var user = await um.FindByEmailAsync(email);
            if (user is not null)
            {
                var old = await db.ResetCodes.Where(c => c.UserId == user.Id && c.ConsumedAt == null).ToListAsync(ct);
                foreach (var c in old) c.ConsumedAt = DateTime.UtcNow;

                var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
                db.ResetCodes.Add(new PasswordResetCode
                {
                    UserId = user.Id,
                    CodeHash = CodeHash(user.Id, code),
                    CreatedAt = DateTime.UtcNow,
                    ExpiresAt = DateTime.UtcNow.AddMinutes(o.ResetCodeMinutes)
                });
                await db.SaveChangesAsync(ct);

                try
                {
                    await mailer.SendAsync(
                        email,
                        "Your ShopIntent verification code",
                        $"Your 6-digit code is {code}. It expires in {o.ResetCodeMinutes} minutes. If you did not request it, ignore this email.",
                        ct);
                }
                catch (Exception ex)
                {
                    log.LogError(ex, "Failed to send reset email to {Email}", email);
                }

                if (o.ExposeResetCode) devCode = code;
            }
        }

        return new ForgotResponse(
            "If an account exists for this email, a 6-digit code was sent.",
            o.ResendCooldownSeconds,
            o.ResetCodeMinutes * 60,
            devCode);
    }

    public async Task<(string? Token, IActionResult? Error)> VerifyAsync(string email, string code, CancellationToken ct)
    {
        var user = await um.FindByEmailAsync(email.Trim().ToLowerInvariant());
        if (user is null)
            return (null, Problems.Make(400, "reset_code_invalid", "The code is incorrect."));

        var rc = await db.ResetCodes
            .Where(c => c.UserId == user.Id && c.ConsumedAt == null)
            .OrderByDescending(c => c.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (rc is null || rc.ExpiresAt <= DateTime.UtcNow)
            return (null, Problems.Make(400, "reset_code_expired", "The code expired. Request a new one."));

        if (rc.Attempts >= o.MaxCodeAttempts)
        {
            rc.ConsumedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            return (null, Problems.Make(429, "reset_too_many_attempts", "Too many wrong attempts. Request a new code."));
        }

        var ok = CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(CodeHash(user.Id, code.Trim())),
            Encoding.UTF8.GetBytes(rc.CodeHash));

        if (!ok)
        {
            rc.Attempts++;
            await db.SaveChangesAsync(ct);
            return (null, Problems.Make(
                400,
                "reset_code_invalid",
                "The code is incorrect.",
                null,
                new { attemptsLeft = Math.Max(0, o.MaxCodeAttempts - rc.Attempts) }));
        }

        rc.ConsumedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return (await um.GeneratePasswordResetTokenAsync(user), null);
    }
}

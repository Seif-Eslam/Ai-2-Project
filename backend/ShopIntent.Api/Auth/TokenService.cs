namespace ShopIntent.Api;

public class TokenService(IOptions<JwtOptions> opt, AppDbContext db, UserManager<ApplicationUser> um)
{
    readonly JwtOptions o = opt.Value;

    public static string Hash(string raw) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));

    (string token, DateTime expires) CreateAccess(ApplicationUser u)
    {
        var expires = DateTime.UtcNow.AddMinutes(o.AccessMinutes);
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(o.Key));
        var descriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(new[]
            {
                new Claim("sub", u.Id),
                new Claim("email", u.Email ?? ""),
                new Claim("name", u.FullName),
                new Claim("jti", Guid.NewGuid().ToString())
            }),
            Expires = expires,
            Issuer = o.Issuer,
            Audience = o.Audience,
            SigningCredentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256)
        };
        return (new JsonWebTokenHandler().CreateToken(descriptor), expires);
    }

    (string raw, DateTime expires, RefreshToken entity) StageRefresh(string userId, bool remember)
    {
        var raw = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
            .Replace('+', '-').Replace('/', '_').TrimEnd('=');
        var expires = remember
            ? DateTime.UtcNow.AddDays(o.RefreshDaysRemember)
            : DateTime.UtcNow.AddHours(o.RefreshHoursSession);
        var entity = new RefreshToken
        {
            UserId = userId,
            TokenHash = Hash(raw),
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = expires,
            RememberMe = remember
        };
        db.RefreshTokens.Add(entity);
        return (raw, expires, entity);
    }

    public async Task<AuthResponse> IssueAsync(ApplicationUser u, bool remember, CancellationToken ct)
    {
        var (access, aExp) = CreateAccess(u);
        var (refresh, rExp, _) = StageRefresh(u.Id, remember);
        await db.SaveChangesAsync(ct);
        return new AuthResponse(access, aExp, refresh, rExp, new UserDto(u.Id, u.FullName, u.StoreName, u.Email ?? ""));
    }

    public async Task<AuthResponse?> RefreshAsync(string raw, CancellationToken ct)
    {
        var h = Hash(raw);
        var rt = await db.RefreshTokens.FirstOrDefaultAsync(x => x.TokenHash == h, ct);
        if (rt is null) return null;
        if (rt.RevokedAt is not null)
        {
            await RevokeAllAsync(rt.UserId, ct);
            return null;
        }
        if (rt.ExpiresAt <= DateTime.UtcNow) return null;

        var user = await um.FindByIdAsync(rt.UserId);
        if (user is null) return null;

        rt.RevokedAt = DateTime.UtcNow;
        var (access, aExp) = CreateAccess(user);
        var (newRaw, rExp, _) = StageRefresh(user.Id, rt.RememberMe);
        rt.ReplacedByHash = Hash(newRaw);
        await db.SaveChangesAsync(ct);

        return new AuthResponse(access, aExp, newRaw, rExp, new UserDto(user.Id, user.FullName, user.StoreName, user.Email ?? ""));
    }

    public Task RevokeAsync(string raw, CancellationToken ct)
    {
        var h = Hash(raw);
        return db.RefreshTokens.Where(x => x.TokenHash == h && x.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, DateTime.UtcNow), ct);
    }

    public Task RevokeAllAsync(string userId, CancellationToken ct) =>
        db.RefreshTokens.Where(x => x.UserId == userId && x.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, DateTime.UtcNow), ct);
}

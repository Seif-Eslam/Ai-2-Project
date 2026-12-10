namespace ShopIntent.Api;

public sealed class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> log) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        var (status, code, title) = ex switch
        {
            MlUnavailableException => (503, "ml_unavailable", "The prediction service is unavailable. Try again in a minute."),
            BadHttpRequestException b => (b.StatusCode, "bad_request", "Bad request."),
            _ => (500, "server_error", "Unexpected server error.")
        };
        if (status >= 500) log.LogError(ex, "Unhandled exception");
        else log.LogWarning(ex, "Handled {Code}", code);

        ctx.Response.StatusCode = status;
        await ctx.Response.WriteAsJsonAsync(new { title, status, code }, ct);
        return true;
    }
}

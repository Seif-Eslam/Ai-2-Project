namespace ShopIntent.Api;

[ApiController, AllowAnonymous, Route("api/health")]
public class HealthController(AppDbContext db, MlClient ml, ReferenceData refs) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var dbOk = await db.Database.CanConnectAsync(ct);

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(6)); // do not wait longer than 6s on health probe
        string mlState;
        string? mlVersion = null;
        try
        {
            var h = await ml.HealthAsync(cts.Token);
            mlVersion = h?.ModelVersion;
            mlState = "up";
        }
        catch
        {
            mlState = "down_or_waking";
        }

        return Ok(new
        {
            api = "up",
            db = dbOk ? "up" : "down",
            ml = mlState,
            modelVersion = refs.Meta.ModelVersion,
            modelVersionMatches = mlVersion is null ? (bool?)null : mlVersion == refs.Meta.ModelVersion
        });
    }
}

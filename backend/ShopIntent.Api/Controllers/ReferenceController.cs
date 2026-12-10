namespace ShopIntent.Api;

[ApiController, Authorize, Route("api")]
public class ReferenceController(ReferenceData refs, AppDbContext db, IOptions<UploadOptions> uo) : ControllerBase
{
    [HttpGet("meta")]
    public IActionResult Meta() => Ok(new
    {
        modelName = refs.Meta.ModelName,
        modelVersion = refs.Meta.ModelVersion,
        threshold = refs.Meta.Threshold,
        segmentRule = new { highFrom = refs.Meta.Threshold, mediumFrom = refs.Meta.Threshold / 2 },
        limits = new { maxRows = uo.Value.MaxRows, maxFileMb = uo.Value.MaxFileMb },
        known = new { months = refs.KnownMonths, visitorTypes = refs.Defaults.Known["VisitorType"] }
    });

    [HttpGet("columns")]
    public IActionResult ColumnsList() => Ok(Columns.All);

    [AllowAnonymous, HttpGet("template.csv")]
    public IActionResult Template()
    {
        var path = Path.Combine(refs.DataDir, "template.csv");
        return System.IO.File.Exists(path)
            ? File(System.IO.File.ReadAllBytes(path), "text/csv; charset=utf-8", "shopintent_template.csv")
            : Problems.Make(404, "template_missing", "The template file is missing on the server.");
    }

    [HttpGet("reference/defaults")]
    public IActionResult Defaults() => Content(refs.DefaultsJson, "application/json");

    [HttpGet("sample")]
    public async Task<IActionResult> Sample([FromQuery] int take = 5, CancellationToken ct = default)
    {
        var b = await db.Batches.AsNoTracking().FirstOrDefaultAsync(x => x.IsSample, ct);
        if (b is null) return Problems.Make(404, "batch_not_found", "Sample data is not loaded yet.");
        take = Math.Clamp(take, 1, 20);
        var rows = await db.Sessions.AsNoTracking().Where(s => s.BatchId == b.Id).OrderBy(s => s.Id)
            .Take(take).Select(s => s.RawJson).ToListAsync(ct);
        return Ok(new
        {
            batchId = b.Id,
            rowCount = b.RowCount,
            columns = JsonSerializer.Deserialize<string[]>(b.HeadersJson),
            rows = rows.Select(r => JsonSerializer.Deserialize<string[]>(r))
        });
    }
}

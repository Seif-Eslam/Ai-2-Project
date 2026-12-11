namespace ShopIntent.Api;

[ApiController, Authorize, Route("api/insights")]
public class InsightsController(AppDbContext db, IOptions<SpecialDayOptions> sdo) : ControllerBase
{
    static readonly string[] SpecialDayLabels = ["0.0", "0.0-0.2", "0.2-0.4", "0.4-0.6", "0.6-0.8", "0.8-1.0"];

    static int SpecialDayBin(double v) => v switch
    {
        <= 0.0 => 0,
        <= 0.2 => 1,
        <= 0.4 => 2,
        <= 0.6 => 3,
        <= 0.8 => 4,
        _ => 5
    };

    [HttpGet("behavior")]
    public async Task<IActionResult> Behavior(CancellationToken ct)
    {
        var uid = User.FindFirstValue("sub")!;
        var batch = await db.Batches.AsNoTracking()
            .Where(b => b.UserId == uid)
            .OrderByDescending(b => b.UploadedAt).ThenByDescending(b => b.Id)
            .FirstOrDefaultAsync(ct);

        if (batch is null)
            return Problems.Make(404, "batch_not_found", "No data available yet.");

        var headers = JsonSerializer.Deserialize<string[]>(batch.HeadersJson) ?? [];
        var pvIdx = Array.FindIndex(headers, h => h.Equals("PageValues", StringComparison.OrdinalIgnoreCase));
        var sdIdx = Array.FindIndex(headers, h => h.Equals("SpecialDay", StringComparison.OrdinalIgnoreCase));

        var rows = await db.Sessions.AsNoTracking()
            .Where(s => s.BatchId == batch.Id)
            .Select(s => new { s.Month, s.VisitorType, s.Weekend, s.Date, s.WillBuy, s.RawJson })
            .ToListAsync(ct);

        int total = rows.Count;
        int buyers = rows.Count(r => r.WillBuy);

        var byMonth = rows.GroupBy(r => r.Month)
            .OrderBy(g => Array.IndexOf(DateFeatures.MonthNames, g.Key))
            .Select(g => new { Label = g.Key, Sessions = g.Count(), Buyers = g.Count(x => x.WillBuy) })
            .ToList();

        var byVisitor = rows.GroupBy(r => r.VisitorType)
            .OrderBy(g => g.Key)
            .Select(g => new { Label = g.Key, Sessions = g.Count(), Buyers = g.Count(x => x.WillBuy) })
            .ToList();

        var monthLabels = byMonth.Select(m => m.Label).ToList();
        var monthVisitorSeries = new Dictionary<string, double[]>();
        foreach (var v in byVisitor)
        {
            var rates = new double[monthLabels.Count];
            for (int i = 0; i < monthLabels.Count; i++)
            {
                var ml = monthLabels[i];
                var sub = rows.Where(r => r.VisitorType == v.Label && r.Month == ml).ToList();
                rates[i] = sub.Count == 0 ? 0.0 : sub.Count(x => x.WillBuy) / (double)sub.Count;
            }
            monthVisitorSeries[v.Label] = rates;
        }

        var sdSessions = new int[6];
        var sdBuyers = new int[6];
        int pvZeroSessions = 0, pvZeroBuyers = 0, pvPosSessions = 0, pvPosBuyers = 0;
        var sdOpts = sdo.Value;

        foreach (var r in rows)
        {
            string[]? raw = null;
            if (pvIdx >= 0 || sdIdx >= 0)
                raw = JsonSerializer.Deserialize<string[]>(r.RawJson);

            double sdVal = 0.0;
            if (sdIdx >= 0 && raw is not null && sdIdx < raw.Length &&
                double.TryParse(raw[sdIdx], NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedSd))
                sdVal = parsedSd;
            else if (r.Date.HasValue)
                sdVal = DateFeatures.SpecialDayOf(r.Date.Value, sdOpts);

            int bin = SpecialDayBin(sdVal);
            sdSessions[bin]++;
            if (r.WillBuy) sdBuyers[bin]++;

            if (pvIdx >= 0 && raw is not null && pvIdx < raw.Length &&
                double.TryParse(raw[pvIdx], NumberStyles.Float, CultureInfo.InvariantCulture, out var pv))
            {
                if (pv > 0)
                {
                    pvPosSessions++;
                    if (r.WillBuy) pvPosBuyers++;
                }
                else
                {
                    pvZeroSessions++;
                    if (r.WillBuy) pvZeroBuyers++;
                }
            }
        }

        int wkdaySessions = rows.Count(r => !r.Weekend);
        int wkdayBuyers = rows.Count(r => !r.Weekend && r.WillBuy);
        int wkendSessions = rows.Count(r => r.Weekend);
        int wkendBuyers = rows.Count(r => r.Weekend && r.WillBuy);

        return Ok(new
        {
            totals = new
            {
                sessions = total,
                buyers,
                purchaseRate = total == 0 ? 0.0 : buyers / (double)total
            },
            byMonth = new
            {
                labels = monthLabels,
                sessions = byMonth.Select(m => m.Sessions),
                rate = byMonth.Select(m => m.Sessions == 0 ? 0.0 : m.Buyers / (double)m.Sessions)
            },
            byVisitorType = new
            {
                labels = byVisitor.Select(v => v.Label),
                sessions = byVisitor.Select(v => v.Sessions),
                rate = byVisitor.Select(v => v.Sessions == 0 ? 0.0 : v.Buyers / (double)v.Sessions)
            },
            byMonthVisitor = new
            {
                labels = monthLabels,
                series = monthVisitorSeries
            },
            bySpecialDay = new
            {
                labels = SpecialDayLabels,
                sessions = sdSessions,
                rate = Enumerable.Range(0, 6).Select(i => sdSessions[i] == 0 ? 0.0 : sdBuyers[i] / (double)sdSessions[i])
            },
            byWeekend = new
            {
                labels = new[] { "Weekday", "Weekend" },
                sessions = new[] { wkdaySessions, wkendSessions },
                rate = new[]
                {
                    wkdaySessions == 0 ? 0.0 : wkdayBuyers / (double)wkdaySessions,
                    wkendSessions == 0 ? 0.0 : wkendBuyers / (double)wkendSessions
                }
            },
            byPageValues = pvIdx >= 0 ? new
            {
                labels = new[] { "PageValues = 0", "PageValues > 0" },
                sessions = new[] { pvZeroSessions, pvPosSessions },
                rate = new[]
                {
                    pvZeroSessions == 0 ? 0.0 : pvZeroBuyers / (double)pvZeroSessions,
                    pvPosSessions == 0 ? 0.0 : pvPosBuyers / (double)pvPosSessions
                }
            } : null
        });
    }
}
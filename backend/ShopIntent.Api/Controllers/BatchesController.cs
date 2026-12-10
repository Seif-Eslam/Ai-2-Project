namespace ShopIntent.Api;

public class SessionsQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 25; // clamped to 10..100
    public string Prediction { get; set; } = "all"; // all | buy | nobuy
    public string Segment { get; set; } = "all"; // all | high | medium | low
    public string? Q { get; set; } // search in SessionId
    public string Sort { get; set; } = "probability_desc"; // probability_desc | probability_asc | session
}

[ApiController, Authorize, Route("api/batches")]
public class BatchesController(AppDbContext db, CsvIngestService ingest, MlClient ml, IOptions<UploadOptions> uo) : ControllerBase
{
    string Uid => User.FindFirstValue("sub")!;

    Task<UploadBatch?> FindAsync(int id, CancellationToken ct)
    {
        var uid = Uid;
        return db.Batches.AsNoTracking().FirstOrDefaultAsync(b => b.Id == id && (b.IsSample || b.UserId == uid), ct);
    }

    static object Info(UploadBatch b) => new
    {
        b.Id,
        b.FileName,
        b.UploadedAt,
        b.IsSample,
        b.ModelName,
        b.ModelVersion,
        b.Threshold,
        b.RowCount
    };

    // ---------- File reading ----------
    (IActionResult? Error, IngestResult? Result) ReadFile(IFormFile? file)
    {
        var up = uo.Value;
        if (file is null || file.Length == 0)
            return (Problems.Make(400, "csv_missing_file", "Choose a CSV file to upload."), null);
        if (!Path.GetExtension(file.FileName).Equals(".csv", StringComparison.OrdinalIgnoreCase))
            return (Problems.Make(400, "csv_wrong_type", "Only .csv files are accepted."), null);
        if (file.Length > up.MaxFileMb * 1024L * 1024L)
            return (Problems.Make(413, "csv_too_large", $"The file is larger than {up.MaxFileMb} MB."), null);

        using var stream = file.OpenReadStream();
        return (null, ingest.Parse(stream));
    }

    IActionResult ReportProblem(IngestResult r)
    {
        var rep = r.Report;
        if (rep.MissingColumns.Count > 0)
            return Problems.Make(422, "csv_missing_columns", $"Missing required columns: {string.Join(", ", rep.MissingColumns)}.", null, rep);
        if (rep.TooManyRows)
            return Problems.Make(413, "csv_too_many_rows", $"The file has more than {uo.Value.MaxRows} rows.", null, rep);
        if (rep.TotalRows == 0)
            return Problems.Make(422, "csv_empty", "The file has no data rows.", null, rep);
        return Problems.Make(422, "csv_validation_failed", $"{rep.ErrorRows} rows need attention before scoring.", null, rep);
    }

    // ---------- Validate ----------
    [HttpPost("validate"), Consumes("multipart/form-data"), RequestSizeLimit(12_000_000)]
    public IActionResult Validate(IFormFile? file)
    {
        var (error, r) = ReadFile(file);
        if (error is not null) return error;
        return Ok(new { valid = r!.Ok, report = r.Report });
    }

    // ---------- Create ----------
    [HttpPost, Consumes("multipart/form-data"), RequestSizeLimit(12_000_000)]
    public async Task<IActionResult> Create(IFormFile? file, CancellationToken ct)
    {
        var (error, r) = ReadFile(file);
        if (error is not null) return error;
        if (!r!.Ok) return ReportProblem(r);

        var res = await ml.PredictAsync(r.Rows.Select(x => x.Visit).ToList(), ct);
        if (res.Results.Count != r.Rows.Count)
            throw new MlUnavailableException("The prediction service returned an unexpected number of results.");

        var name = Path.GetFileName(file!.FileName);
        var batch = new UploadBatch
        {
            UserId = Uid,
            FileName = name.Length > 200 ? name[..200] : name,
            UploadedAt = DateTime.UtcNow,
            IsSample = false,
            ModelName = res.ModelName,
            ModelVersion = res.ModelVersion,
            Threshold = res.Threshold,
            RowCount = r.Rows.Count,
            HeadersJson = JsonSerializer.Serialize(r.Headers),
            WarningsJson = JsonSerializer.Serialize(r.Report.Warnings)
        };
        for (int i = 0; i < r.Rows.Count; i++)
        {
            var row = r.Rows[i];
            var p = res.Results[i].Probability;
            batch.Sessions.Add(new SessionPrediction
            {
                SessionId = row.SessionId,
                Date = row.Date,
                Month = row.Visit.Month,
                VisitorType = row.Visit.VisitorType,
                Weekend = row.Visit.Weekend,
                Probability = p,
                WillBuy = res.Results[i].WillBuy,
                Segment = Segments.Of(p, res.Threshold),
                RawJson = JsonSerializer.Serialize(row.RawFields)
            });
        }
        db.Batches.Add(batch);
        await db.SaveChangesAsync(ct);
        await TrimOldAsync(ct);

        return StatusCode(201, new
        {
            batchId = batch.Id,
            rowCount = batch.RowCount,
            warnings = r.Report.Warnings,
            modelName = batch.ModelName,
            modelVersion = batch.ModelVersion,
            threshold = batch.Threshold
        });
    }

    // Keep only the latest N batches per user (to stay within the 1 GB free DB limit)
    async Task TrimOldAsync(CancellationToken ct)
    {
        var keep = Math.Max(1, uo.Value.KeepBatchesPerUser);
        var uid = Uid;
        var old = await db.Batches.Where(b => b.UserId == uid)
            .OrderByDescending(b => b.UploadedAt).ThenByDescending(b => b.Id)
            .Skip(keep).Select(b => b.Id).ToListAsync(ct);
        if (old.Count > 0) await db.Batches.Where(b => old.Contains(b.Id)).ExecuteDeleteAsync(ct);
    }

    // ---------- Latest ----------
    [HttpGet("latest")]
    public async Task<IActionResult> Latest(CancellationToken ct)
    {
        var uid = Uid;
        var b = await db.Batches.AsNoTracking().Where(x => x.UserId == uid)
                    .OrderByDescending(x => x.UploadedAt).ThenByDescending(x => x.Id).FirstOrDefaultAsync(ct)
                ?? await db.Batches.AsNoTracking().FirstOrDefaultAsync(x => x.IsSample, ct);
        return b is null ? Problems.Make(404, "batch_not_found", "No data available yet.") : Ok(Info(b));
    }

    // ---------- Summary ----------
    [HttpGet("{id:int}/summary")]
    public async Task<IActionResult> Summary(int id, CancellationToken ct)
    {
        var batch = await FindAsync(id, ct);
        if (batch is null) return Problems.Make(404, "batch_not_found", "Batch not found.");

        var q = db.Sessions.AsNoTracking().Where(s => s.BatchId == id);
        var monthly = (await q.GroupBy(s => s.Month)
                .Select(g => new { Month = g.Key, Sessions = g.Count(), Buyers = g.Count(x => x.WillBuy) })
                .ToListAsync(ct))
            .OrderBy(x => Array.IndexOf(DateFeatures.MonthNames, x.Month)).ToList();

        var visitors = (await q.GroupBy(s => s.VisitorType)
                .Select(g => new { Type = g.Key, Sessions = g.Count(), Buyers = g.Count(x => x.WillBuy) })
                .ToListAsync(ct))
            .OrderBy(x => x.Type).ToList();

        var seg = await q.GroupBy(s => s.Segment).Select(g => new { g.Key, N = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.N, ct);

        int total = monthly.Sum(x => x.Sessions);
        int buyers = monthly.Sum(x => x.Buyers);
        int? actualBuyers = batch.IsSample ? await q.CountAsync(s => s.ActualRevenue == true, ct) : null;
        var warnings = JsonSerializer.Deserialize<List<string>>(batch.WarningsJson) ?? new List<string>();

        return Ok(new
        {
            batch = Info(batch),
            totals = new
            {
                sessions = total,
                predictedBuyers = buyers,
                predictedBuyerRate = total == 0 ? 0 : buyers / (double)total,
                actualBuyers,
                actualPurchaseRate = actualBuyers is null || total == 0 ? (double?)null : actualBuyers.Value / (double)total,
                monthsCount = monthly.Count
            },
            classBalance = actualBuyers is null
                ? new { basis = "predicted", purchase = buyers, noPurchase = total - buyers }
                : new { basis = "actual", purchase = actualBuyers.Value, noPurchase = total - actualBuyers.Value },
            segments = new
            {
                high = seg.GetValueOrDefault("High"),
                medium = seg.GetValueOrDefault("Medium"),
                low = seg.GetValueOrDefault("Low")
            },
            sessionsPerMonth = new
            {
                labels = monthly.Select(x => x.Month),
                sessions = monthly.Select(x => x.Sessions),
                buyers = monthly.Select(x => x.Buyers),
                buyerRate = monthly.Select(x => x.Sessions == 0 ? 0 : x.Buyers / (double)x.Sessions),
                peak = monthly.MaxBy(x => x.Sessions)?.Month
            },
            byVisitorType = new
            {
                labels = visitors.Select(x => x.Type),
                sessions = visitors.Select(x => x.Sessions),
                buyerRate = visitors.Select(x => x.Sessions == 0 ? 0 : x.Buyers / (double)x.Sessions)
            },
            warnings
        });
    }

    // ---------- Sessions (Results table) ----------
    [HttpGet("{id:int}/sessions")]
    public async Task<IActionResult> Sessions(int id, [FromQuery] SessionsQuery qs, CancellationToken ct)
    {
        var batch = await FindAsync(id, ct);
        if (batch is null) return Problems.Make(404, "batch_not_found", "Batch not found.");

        var s = db.Sessions.AsNoTracking().Where(x => x.BatchId == id);
        if (qs.Prediction == "buy") s = s.Where(x => x.WillBuy);
        else if (qs.Prediction == "nobuy") s = s.Where(x => !x.WillBuy);
        if (qs.Segment is "high" or "medium" or "low")
        {
            var seg = char.ToUpperInvariant(qs.Segment[0]) + qs.Segment[1..];
            s = s.Where(x => x.Segment == seg);
        }
        if (!string.IsNullOrWhiteSpace(qs.Q))
        {
            var term = qs.Q.Trim();
            s = s.Where(x => x.SessionId.Contains(term));
        }

        var total = await s.CountAsync(ct);
        s = qs.Sort switch
        {
            "probability_asc" => s.OrderBy(x => x.Probability).ThenBy(x => x.Id),
            "session" => s.OrderBy(x => x.Id),
            _ => s.OrderByDescending(x => x.Probability).ThenBy(x => x.Id)
        };
        var size = Math.Clamp(qs.PageSize, 10, 100);
        var page = Math.Max(1, qs.Page);
        var items = await s.Skip((page - 1) * size).Take(size)
            .Select(x => new { x.Id, x.SessionId, x.Probability, x.WillBuy, x.Segment, x.Month, x.VisitorType, x.Date })
            .ToListAsync(ct);

        return Ok(new
        {
            page,
            pageSize = size,
            total,
            totalPages = (int)Math.Ceiling(total / (double)size),
            threshold = batch.Threshold,
            items
        });
    }

    // ---------- Export ----------
    [HttpGet("{id:int}/export")]
    public async Task<IActionResult> Export(int id, CancellationToken ct)
    {
        var batch = await FindAsync(id, ct);
        if (batch is null) return Problems.Make(404, "batch_not_found", "Batch not found.");

        var headers = JsonSerializer.Deserialize<string[]>(batch.HeadersJson) ?? [];
        using var ms = new MemoryStream();
        await using (var writer = new StreamWriter(ms, new UTF8Encoding(true), leaveOpen: true)) // BOM for Excel
        await using (var csv = new CsvWriter(writer, CultureInfo.InvariantCulture))
        {
            foreach (var h in headers) csv.WriteField(h);
            csv.WriteField("Probability");
            csv.WriteField("Prediction");
            csv.WriteField("Segment");
            await csv.NextRecordAsync();

            await foreach (var s in db.Sessions.AsNoTracking().Where(x => x.BatchId == id).OrderBy(x => x.Id)
                .AsAsyncEnumerable().WithCancellation(ct))
            {
                var raw = JsonSerializer.Deserialize<string[]>(s.RawJson) ?? [];
                foreach (var f in raw) csv.WriteField(f);
                csv.WriteField(s.Probability.ToString("0.0000", CultureInfo.InvariantCulture));
                csv.WriteField(s.WillBuy ? "Will Buy" : "Won't Buy");
                csv.WriteField(s.Segment);
                await csv.NextRecordAsync();
            }
        }
        return File(ms.ToArray(), "text/csv; charset=utf-8", $"shopintent_results_{batch.Id}.csv");
    }

    // ---------- Delete ----------
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var uid = Uid;
        var n = await db.Batches.Where(b => b.Id == id && b.UserId == uid && !b.IsSample).ExecuteDeleteAsync(ct);
        return n == 0 ? Problems.Make(404, "batch_not_found", "Batch not found.") : NoContent();
    }
}

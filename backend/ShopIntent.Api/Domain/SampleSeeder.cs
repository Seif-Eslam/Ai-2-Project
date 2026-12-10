namespace ShopIntent.Api;

public class SampleSeeder(AppDbContext db, ReferenceData refs, ILogger<SampleSeeder> log)
{
    public async Task SeedAsync(CancellationToken ct = default)
    {
        var meta = refs.Meta;
        var existing = await db.Batches.AsNoTracking().FirstOrDefaultAsync(b => b.IsSample, ct);
        if (existing is not null && existing.ModelVersion == meta.ModelVersion) return;
        if (existing is not null)
        {
            log.LogWarning("Sample dataset was built by model {Old}; reseeding for {New}", existing.ModelVersion, meta.ModelVersion);
            await db.Batches.Where(b => b.Id == existing.Id).ExecuteDeleteAsync(ct);
        }

        var path = Path.Combine(refs.DataDir, "sample_predictions.csv");
        if (!File.Exists(path)) throw new FileNotFoundException($"Missing '{path}'.");

        using var reader = new StreamReader(path, Encoding.UTF8);
        using var csv = new CsvReader(reader, new CsvConfiguration(CultureInfo.InvariantCulture) { HasHeaderRecord = true });
        await csv.ReadAsync();
        csv.ReadHeader();
        var all = csv.HeaderRecord!;
        var idx = all.Select((h, i) => (h, i)).ToDictionary(x => x.h, x => x.i);
        var headers = all.Where(h => h != "Probability").ToArray(); // original columns + Revenue

        var batch = new UploadBatch
        {
            UserId = null,
            FileName = "online_shoppers.csv (sample)",
            IsSample = true,
            UploadedAt = DateTime.UtcNow,
            ModelName = meta.ModelName,
            ModelVersion = meta.ModelVersion,
            Threshold = meta.Threshold,
            HeadersJson = JsonSerializer.Serialize(headers),
            WarningsJson = "[]"
        };
        db.Batches.Add(batch);
        await db.SaveChangesAsync(ct);
        var batchId = batch.Id;

        var buf = new List<SessionPrediction>(2000);
        int n = 0;
        while (await csv.ReadAsync())
        {
            var rec = csv.Parser.Record!;
            double p = double.Parse(rec[idx["Probability"]], CultureInfo.InvariantCulture);
            buf.Add(new SessionPrediction
            {
                BatchId = batchId,
                SessionId = rec[idx["SessionId"]],
                Month = rec[idx["Month"]],
                VisitorType = rec[idx["VisitorType"]],
                Weekend = rec[idx["Weekend"]] == "1",
                Probability = p,
                WillBuy = p >= meta.Threshold,
                Segment = Segments.Of(p, meta.Threshold),
                ActualRevenue = rec[idx["Revenue"]] == "1",
                RawJson = JsonSerializer.Serialize(headers.Select(h => rec[idx[h]]).ToArray())
            });
            n++;
            if (buf.Count == 2000)
            {
                db.Sessions.AddRange(buf);
                await db.SaveChangesAsync(ct);
                db.ChangeTracker.Clear();
                buf.Clear();
            }
        }
        if (buf.Count > 0)
        {
            db.Sessions.AddRange(buf);
            await db.SaveChangesAsync(ct);
            db.ChangeTracker.Clear();
        }
        await db.Batches.Where(b => b.Id == batchId).ExecuteUpdateAsync(s => s.SetProperty(b => b.RowCount, n), ct);
        log.LogInformation("Sample dataset loaded: {Rows} sessions", n);
    }
}

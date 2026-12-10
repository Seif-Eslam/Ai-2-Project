namespace ShopIntent.Api;

public record RowError(int Row, string Column, string Message, string? Value);

public class CsvReport
{
    public int TotalRows { get; set; }
    public int ErrorRows { get; set; }
    public bool Truncated { get; set; }
    public bool TooManyRows { get; set; }
    public List<string> MissingColumns { get; set; } = new();
    public List<string> UnknownColumns { get; set; } = new();
    public List<RowError> Errors { get; set; } = new();
    public List<string> Warnings { get; set; } = new();
}

public class ParsedRow
{
    public int RowNo { get; set; }
    public string SessionId { get; set; } = "";
    public DateTime Date { get; set; }
    public VisitDto Visit { get; set; } = null!;
    public string[] RawFields { get; set; } = [];
}

public class IngestResult
{
    public string[] Headers { get; set; } = [];
    public List<ParsedRow> Rows { get; } = new();
    public CsvReport Report { get; } = new();
    public bool Ok => Report.MissingColumns.Count == 0 && Report.ErrorRows == 0 && !Report.TooManyRows && Report.TotalRows > 0;
}

public class CsvIngestService(IOptions<UploadOptions> uo, IOptions<SpecialDayOptions> sdo, ReferenceData refs)
{
    static readonly string[] VisitorTypes = ["New_Visitor", "Returning_Visitor", "Other"];
    static readonly string[] DateFormats = ["yyyy-MM-dd", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-ddTHH:mm:ss"];

    public IngestResult Parse(Stream stream)
    {
        var up = uo.Value;
        var sd = sdo.Value;
        var known = refs.KnownMonths;
        var result = new IngestResult();
        var rep = result.Report;
        var errorRows = new HashSet<int>();

        using var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var conf = new CsvConfiguration(CultureInfo.InvariantCulture)
        {
            HasHeaderRecord = true,
            DetectDelimiter = true,
            TrimOptions = TrimOptions.Trim,
            BadDataFound = null,
            MissingFieldFound = null,
            HeaderValidated = null
        };
        using var csv = new CsvReader(reader, conf);

        if (!csv.Read() || !csv.ReadHeader() || csv.HeaderRecord is null || csv.HeaderRecord.Length == 0)
            return result; // empty file: TotalRows = 0

        var headers = csv.HeaderRecord.Select(h => h.Trim()).ToArray();
        result.Headers = headers;
        var idx = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (int i = 0; i < headers.Length; i++) idx.TryAdd(headers[i], i);

        rep.MissingColumns = Columns.Required.Where(c => !idx.ContainsKey(c)).ToList();
        rep.UnknownColumns = headers
            .Where(h => h.Length > 0 && !Columns.All.Any(c => c.Name.Equals(h, StringComparison.OrdinalIgnoreCase)))
            .ToList();
        if (rep.UnknownColumns.Count > 0)
            rep.Warnings.Add($"Ignored unknown columns: {string.Join(", ", rep.UnknownColumns)}.");
        if (rep.MissingColumns.Count > 0) return result;

        int unseenMonths = 0, defaultedIds = 0, duplicateIds = 0;
        var seenIds = new HashSet<string>();

        while (csv.Read())
        {
            var rec = csv.Parser.Record!;
            if (rec.All(string.IsNullOrWhiteSpace)) continue;
            rep.TotalRows++;
            if (rep.TotalRows > up.MaxRows) { rep.TooManyRows = true; break; }

            int rowNo = csv.Parser.Row; // spreadsheet row (header = 1)
            bool rowBad = false;

            string Cell(string col) => idx.TryGetValue(col, out var i) && i < rec.Length ? (rec[i] ?? "").Trim() : "";

            void Err(string col, string msg, string value)
            {
                rowBad = true;
                if (errorRows.Add(rowNo)) rep.ErrorRows++;
                if (rep.Errors.Count < up.MaxReportedErrors)
                    rep.Errors.Add(new RowError(rowNo, col, msg, value.Length == 0 ? null : value));
                else
                    rep.Truncated = true;
            }

            double? Num(string col, double min, double max)
            {
                var s = Cell(col);
                if (s.Length == 0) { Err(col, "Value is required.", s); return null; }
                if (!double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) || double.IsNaN(d) || double.IsInfinity(d))
                {
                    Err(col, s.Contains(',') ? "Use a dot as the decimal separator (for example 0.05)." : "Must be a number.", s);
                    return null;
                }
                if (d < min || d > max)
                {
                    Err(col, max >= int.MaxValue ? $"Must be {min} or more." : $"Must be between {min} and {max}.", s);
                    return null;
                }
                return d;
            }

            int? Whole(string col, int min)
            {
                var d = Num(col, min, int.MaxValue);
                if (d is null) return null;
                if (d.Value != Math.Floor(d.Value)) { Err(col, "Must be a whole number.", Cell(col)); return null; }
                return (int)d.Value;
            }

            int OptionalId(string col)
            {
                if (Cell(col).Length == 0) { defaultedIds++; return refs.IdDefault(col); }
                return Whole(col, 1) ?? 0;
            }

            var adm = Whole("Administrative", 0);
            var admDur = Num("Administrative_Duration", 0, double.MaxValue);
            var inf = Whole("Informational", 0);
            var infDur = Num("Informational_Duration", 0, double.MaxValue);
            var prod = Whole("ProductRelated", 0);
            var prodDur = Num("ProductRelated_Duration", 0, double.MaxValue);
            var bounce = Num("BounceRates", 0, 1);
            var exit = Num("ExitRates", 0, 1);
            var pageValues = Num("PageValues", 0, double.MaxValue);

            var vtRaw = Cell("VisitorType");
            var visitorType = VisitorTypes.FirstOrDefault(v => v.Equals(vtRaw, StringComparison.OrdinalIgnoreCase));
            if (visitorType is null) Err("VisitorType", $"Must be one of: {string.Join(", ", VisitorTypes)}.", vtRaw);

            DateTime? date = null;
            var dateRaw = Cell("Date");
            if (DateTime.TryParseExact(dateRaw, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsedDate))
                date = parsedDate;
            else
                Err("Date", dateRaw.Length == 0 ? "Value is required." : "Use the format yyyy-MM-dd (for example 2026-11-27).", dateRaw);

            int os = OptionalId("OperatingSystems"), browser = OptionalId("Browser"),
                region = OptionalId("Region"), traffic = OptionalId("TrafficType");

            if (rowBad) continue;

            var d0 = date!.Value;
            var month = DateFeatures.MonthOf(d0);
            if (!known.Contains(month)) unseenMonths++;

            var sid = Cell("SessionId");
            if (sid.Length == 0) sid = $"row-{rowNo}";
            if (sid.Length > 64) sid = sid[..64];
            if (!seenIds.Add(sid)) duplicateIds++;

            var visit = new VisitDto(
                adm!.Value, admDur!.Value, inf!.Value, infDur!.Value, prod!.Value, prodDur!.Value,
                bounce!.Value, exit!.Value, pageValues!.Value, DateFeatures.SpecialDayOf(d0, sd),
                os, browser, region, traffic, month, visitorType!, DateFeatures.IsWeekend(d0));

            var raw = new string[headers.Length];
            for (int i = 0; i < headers.Length; i++) raw[i] = i < rec.Length ? rec[i] ?? "" : "";
            result.Rows.Add(new ParsedRow { RowNo = rowNo, SessionId = sid, Date = d0, Visit = visit, RawFields = raw });
        }

        if (unseenMonths > 0)
        {
            var missing = string.Join(", ", DateFeatures.MonthNames.Where(m => !known.Contains(m)));
            rep.Warnings.Add($"{unseenMonths} rows are from months the model never saw during training ({missing}). Their predictions are less reliable.");
        }
        if (defaultedIds > 0)
            rep.Warnings.Add($"{defaultedIds} empty optional values (OperatingSystems, Browser, Region, TrafficType) were filled with the most common training value.");
        if (duplicateIds > 0)
            rep.Warnings.Add($"{duplicateIds} rows repeat a SessionId.");
        return result;
    }
}

namespace ShopIntent.Api;

public class SingleVisitRequest
{
    [Required] public DateTime? Date { get; set; }
    [Required, RegularExpression("^(New_Visitor|Returning_Visitor|Other)$")] public string? VisitorType { get; set; }
    [Required, Range(0, 1_000_000)] public int? ProductRelated { get; set; }
    [Required, Range(0.0, 100_000_000.0)] public double? ProductRelated_Duration { get; set; }
    [Required, Range(0.0, 1.0)] public double? BounceRates { get; set; }
    [Required, Range(0.0, 1.0)] public double? ExitRates { get; set; }
    [Required, Range(0.0, 1_000_000.0)] public double? PageValues { get; set; }

    // Optional: filled from defaults.json or Date when omitted
    [Range(0, 1_000_000)] public int? Administrative { get; set; }
    [Range(0.0, 100_000_000.0)] public double? Administrative_Duration { get; set; }
    [Range(0, 1_000_000)] public int? Informational { get; set; }
    [Range(0.0, 100_000_000.0)] public double? Informational_Duration { get; set; }
    [Range(0.0, 1.0)] public double? SpecialDay { get; set; }
    [Range(1, 10_000)] public int? OperatingSystems { get; set; }
    [Range(1, 10_000)] public int? Browser { get; set; }
    [Range(1, 10_000)] public int? Region { get; set; }
    [Range(1, 10_000)] public int? TrafficType { get; set; }

    public VisitDto ToVisit(ReferenceData refs, SpecialDayOptions sd, List<string> warnings)
    {
        var d = Date!.Value;
        var month = DateFeatures.MonthOf(d);
        if (!refs.KnownMonths.Contains(month))
            warnings.Add($"The model never saw sessions from {month}. The result is less reliable.");

        int I(int? v, string key) => v ?? (int)Math.Round(refs.NumDefault(key));
        double D(double? v, string key) => v ?? refs.NumDefault(key);

        return new VisitDto(
            I(Administrative, "Administrative"), D(Administrative_Duration, "Administrative_Duration"),
            I(Informational, "Informational"), D(Informational_Duration, "Informational_Duration"),
            ProductRelated!.Value, ProductRelated_Duration!.Value,
            BounceRates!.Value, ExitRates!.Value, PageValues!.Value,
            SpecialDay ?? DateFeatures.SpecialDayOf(d, sd),
            OperatingSystems ?? refs.IdDefault("OperatingSystems"), Browser ?? refs.IdDefault("Browser"),
            Region ?? refs.IdDefault("Region"), TrafficType ?? refs.IdDefault("TrafficType"),
            month, VisitorType!, DateFeatures.IsWeekend(d));
    }
}

public class WhatIfRequest
{
    public SingleVisitRequest Baseline { get; set; } = new();
    public SingleVisitRequest Simulated { get; set; } = new();
}

public record PredictionDto(
    double Probability,
    bool WillBuy,
    string Segment,
    double Threshold,
    string ModelName,
    string ModelVersion,
    string Month,
    double SpecialDay,
    List<string> Warnings);

[ApiController, Authorize, Route("api/predict")]
public class PredictController(MlClient ml, ReferenceData refs, IOptions<SpecialDayOptions> sdo) : ControllerBase
{
    static PredictionDto Build(MlResponse res, int i, VisitDto v, List<string> warnings)
    {
        var r = res.Results[i];
        return new PredictionDto(
            r.Probability, r.WillBuy, Segments.Of(r.Probability, res.Threshold), res.Threshold,
            res.ModelName, res.ModelVersion, v.Month, v.SpecialDay, warnings);
    }

    [HttpPost("single")]
    public async Task<IActionResult> Single(SingleVisitRequest r, CancellationToken ct)
    {
        var warnings = new List<string>();
        var v = r.ToVisit(refs, sdo.Value, warnings);
        var res = await ml.PredictAsync(new[] { v }, ct);
        return Ok(Build(res, 0, v, warnings));
    }

    [HttpPost("whatif")]
    public async Task<IActionResult> WhatIf(WhatIfRequest r, CancellationToken ct)
    {
        var wa = new List<string>();
        var ws = new List<string>();
        var a = r.Baseline.ToVisit(refs, sdo.Value, wa);
        var b = r.Simulated.ToVisit(refs, sdo.Value, ws);
        var res = await ml.PredictAsync(new[] { a, b }, ct);
        var pa = Build(res, 0, a, wa);
        var pb = Build(res, 1, b, ws);
        return Ok(new
        {
            baseline = pa,
            simulated = pb,
            delta = pb.Probability - pa.Probability,
            decisionChanged = pa.WillBuy != pb.WillBuy
        });
    }
}

namespace ShopIntent.Api;

public record VisitDto(
    int Administrative,
    double Administrative_Duration,
    int Informational,
    double Informational_Duration,
    int ProductRelated,
    double ProductRelated_Duration,
    double BounceRates,
    double ExitRates,
    double PageValues,
    double SpecialDay,
    int OperatingSystems,
    int Browser,
    int Region,
    int TrafficType,
    string Month,
    string VisitorType,
    bool Weekend);

public record MlResult(double Probability, bool WillBuy);
public record MlResponse(string ModelName, string ModelVersion, double Threshold, List<MlResult> Results);
public record MlHealth(string Status, string ModelName, string ModelVersion);

public class MlUnavailableException(string message, Exception? inner = null) : Exception(message, inner);

public class MlClient(HttpClient http, IOptions<MlOptions> opt, ILogger<MlClient> log)
{
    static readonly JsonSerializerOptions J = new() { PropertyNamingPolicy = null, PropertyNameCaseInsensitive = true };
    readonly MlOptions o = opt.Value;

    public Task<MlHealth?> HealthAsync(CancellationToken ct) =>
        http.GetFromJsonAsync<MlHealth>("/health", J, ct);

    public async Task<MlResponse> PredictAsync(IReadOnlyList<VisitDto> visits, CancellationToken ct)
    {
        var chunk = Math.Max(1, o.ChunkSize);
        MlResponse? first = null;
        var all = new List<MlResult>(visits.Count);
        for (int i = 0; i < visits.Count; i += chunk)
        {
            var part = visits.Skip(i).Take(chunk).ToList();
            var r = await PostWithRetryAsync(part, ct);
            first ??= r;
            if (r.ModelVersion != first.ModelVersion)
                throw new MlUnavailableException("The model changed while the request was running. Try again.");
            all.AddRange(r.Results);
        }
        return new MlResponse(first!.ModelName, first.ModelVersion, first.Threshold, all);
    }

    async Task<MlResponse> PostWithRetryAsync(List<VisitDto> part, CancellationToken ct)
    {
        Exception? last = null;
        for (int attempt = 1; attempt <= 3; attempt++)
        {
            try
            {
                using var res = await http.PostAsJsonAsync("/predict", part, J, ct);
                if (res.IsSuccessStatusCode)
                    return (await res.Content.ReadFromJsonAsync<MlResponse>(J, ct))!;

                var body = await res.Content.ReadAsStringAsync(ct);
                if ((int)res.StatusCode is >= 400 and < 500)
                    throw new MlUnavailableException($"ML service rejected the request ({(int)res.StatusCode}): {body}");
                last = new HttpRequestException($"ML service returned {(int)res.StatusCode}");
            }
            catch (HttpRequestException e) { last = e; }
            catch (TaskCanceledException e) when (!ct.IsCancellationRequested) { last = e; } // Timeout

            log.LogWarning(last, "ML call failed (attempt {Attempt})", attempt);
            await Task.Delay(TimeSpan.FromSeconds(2 * attempt), ct);
        }
        throw new MlUnavailableException("The prediction service did not respond.", last);
    }
}

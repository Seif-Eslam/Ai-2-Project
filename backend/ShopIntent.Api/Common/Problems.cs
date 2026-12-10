namespace ShopIntent.Api;

public static class Problems
{
    public static ObjectResult Make(int status, string code, string title,
        string? detail = null, object? data = null)
    {
        var pd = new ProblemDetails { Status = status, Title = title, Detail = detail };
        pd.Extensions["code"] = code;
        if (data is not null) pd.Extensions["data"] = data;
        return new ObjectResult(pd)
        {
            StatusCode = status,
            ContentTypes = { "application/problem+json" }
        };
    }
}

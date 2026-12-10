namespace ShopIntent.Api;

public static class Segments
{
    // High if p >= threshold, Medium if p >= threshold / 2, else Low
    public static string Of(double p, double thr) =>
        p >= thr ? "High" : p >= thr / 2 ? "Medium" : "Low";
}

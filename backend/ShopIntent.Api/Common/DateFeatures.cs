namespace ShopIntent.Api;

public static class DateFeatures
{
    // Must match the exact Month labels seen in training data (June, not Jun)
    public static readonly string[] MonthNames =
        ["Jan", "Feb", "Mar", "Apr", "May", "June", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    public static string MonthOf(DateTime d) => MonthNames[d.Month - 1];

    public static bool IsWeekend(DateTime d) => d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;

    // 1.0 at PeakDaysBefore days before the special date, decreasing by 1/HalfWidthDays per day, 0 outside
    public static double SpecialDayOf(DateTime d, SpecialDayOptions o)
    {
        double best = 0;
        foreach (var md in o.Dates)
        {
            var parts = md.Split('-');
            int month = int.Parse(parts[0]), day = int.Parse(parts[1]);
            for (int year = d.Year - 1; year <= d.Year + 1; year++)
            {
                var special = new DateTime(year, month, day);
                double x = (special - d.Date).TotalDays - o.PeakDaysBefore;
                best = Math.Max(best, 1.0 - Math.Abs(x) / o.HalfWidthDays);
            }
        }
        return Math.Round(Math.Max(0, best), 1);
    }
}

namespace ShopIntent.Api;

public record ColumnSpec(string Name, bool Required, string Type, string Description, string? Allowed, string Example);

public static class Columns
{
    public static readonly ColumnSpec[] All =
    [
        new("SessionId", false, "text", "Your own identifier for the session. Generated automatically when empty.", null, "S-1001"),
        new("Date", true, "date", "Session date. Month, Weekend and SpecialDay are derived from it.", "yyyy-MM-dd", "2026-11-27"),
        new("Administrative", true, "integer", "Account and settings pages viewed in the session.", "0 or more", "2"),
        new("Administrative_Duration", true, "number", "Seconds spent on account and settings pages.", "0 or more", "45.5"),
        new("Informational", true, "integer", "Informational pages viewed (about, shipping, contact).", "0 or more", "0"),
        new("Informational_Duration", true, "number", "Seconds spent on informational pages.", "0 or more", "0"),
        new("ProductRelated", true, "integer", "Product pages viewed in the session.", "0 or more", "35"),
        new("ProductRelated_Duration", true, "number", "Seconds spent on product pages.", "0 or more", "1250.8"),
        new("BounceRates", true, "number", "Average bounce rate of the pages visited, from your analytics tool.", "0 to 1", "0.01"),
        new("ExitRates", true, "number", "Average exit rate of the pages visited, from your analytics tool.", "0 to 1", "0.03"),
        new("PageValues", true, "number", "Average value of the pages visited before a purchase (needs e-commerce tracking).", "0 or more", "18.5"),
        new("VisitorType", true, "text", "Type of visitor.", "New_Visitor, Returning_Visitor, Other", "Returning_Visitor"),
        new("OperatingSystems", false, "integer", "Operating system code. Empty = most common value in the training data.", "1 or more", "2"),
        new("Browser", false, "integer", "Browser code. Empty = most common value in the training data.", "1 or more", "2"),
        new("Region", false, "integer", "Region code. Empty = most common value in the training data.", "1 or more", "1"),
        new("TrafficType", false, "integer", "Traffic source code. Empty = most common value in the training data.", "1 or more", "2"),
    ];

    public static readonly string[] Required = All.Where(c => c.Required).Select(c => c.Name).ToArray();
}

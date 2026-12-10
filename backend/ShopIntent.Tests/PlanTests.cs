using System.Globalization;
using System.Text;
using Microsoft.Extensions.Options;
using ShopIntent.Api;
using Xunit;

public class DateFeaturesTests
{
    static readonly SpecialDayOptions Sd = new() { Dates = ["02-14", "05-14"], PeakDaysBefore = 6, HalfWidthDays = 5 };

    [Theory]
    [InlineData("2026-02-08", 1.0)]
    [InlineData("2026-02-07", 0.8)]
    [InlineData("2026-02-09", 0.8)]
    [InlineData("2026-02-05", 0.4)]
    [InlineData("2026-02-14", 0.0)]
    [InlineData("2026-07-01", 0.0)]
    public void SpecialDay_follows_the_formula(string date, double expected) =>
        Assert.Equal(expected, DateFeatures.SpecialDayOf(DateTime.Parse(date, CultureInfo.InvariantCulture), Sd), 3);

    [Fact]
    public void Weekend_is_saturday_and_sunday()
    {
        Assert.True(DateFeatures.IsWeekend(new DateTime(2026, 11, 28)));   // Saturday
        Assert.True(DateFeatures.IsWeekend(new DateTime(2026, 11, 29)));   // Sunday
        Assert.False(DateFeatures.IsWeekend(new DateTime(2026, 11, 27)));  // Friday
    }

    [Fact]
    public void Month_labels_match_the_training_data_style()
    {
        Assert.Equal("June", DateFeatures.MonthOf(new DateTime(2026, 6, 10)));
        Assert.Equal("Nov", DateFeatures.MonthOf(new DateTime(2026, 11, 1)));
    }
}

public class SegmentTests
{
    [Theory]
    [InlineData(0.50, "High")]
    [InlineData(0.41, "High")]
    [InlineData(0.30, "Medium")]
    [InlineData(0.10, "Low")]
    public void Segment_rule(double p, string expected) => Assert.Equal(expected, Segments.Of(p, 0.41));
}

public class ReferenceDataTests
{
    static ReferenceData Refs() => new(Path.Combine(AppContext.BaseDirectory, "Data"));

    [Fact]
    public void Known_months_use_the_same_labels_as_DateFeatures()
    {
        foreach (var m in Refs().KnownMonths) Assert.Contains(m, DateFeatures.MonthNames);
    }

    [Theory]
    [InlineData("Administrative")]
    [InlineData("Administrative_Duration")]
    [InlineData("Informational")]
    [InlineData("Informational_Duration")]
    [InlineData("SpecialDay")]
    [InlineData("OperatingSystems")]
    [InlineData("Browser")]
    [InlineData("Region")]
    [InlineData("TrafficType")]
    public void Defaults_have_every_key_the_API_needs(string key) =>
        Assert.True(Refs().Defaults.Defaults.ContainsKey(key));
}

public class CsvIngestTests
{
    const string Header = "SessionId,Date,Administrative,Administrative_Duration,Informational,Informational_Duration,ProductRelated,ProductRelated_Duration,BounceRates,ExitRates,PageValues,VisitorType";
    const string Good = "S-1,2026-11-27,2,45.5,0,0,35,1250.8,0.01,0.03,18.5,Returning_Visitor";

    static IngestResult Parse(string csv, int maxRows = 100)
    {
        var svc = new CsvIngestService(
            Options.Create(new UploadOptions { MaxRows = maxRows, MaxReportedErrors = 100 }),
            Options.Create(new SpecialDayOptions { Dates = ["02-14", "05-14"] }),
            new ReferenceData(Path.Combine(AppContext.BaseDirectory, "Data")));
        return svc.Parse(new MemoryStream(Encoding.UTF8.GetBytes(csv)));
    }

    [Fact]
    public void Valid_file_is_accepted_and_derived_columns_are_computed()
    {
        var r = Parse(Header + "\n" + Good + "\n");
        Assert.True(r.Ok);
        var row = Assert.Single(r.Rows);
        Assert.Equal("Nov", row.Visit.Month);
        Assert.False(row.Visit.Weekend); // 2026-11-27 is Friday
        Assert.Contains(r.Report.Warnings, w => w.Contains("empty optional values"));
    }

    [Fact]
    public void Missing_required_column_is_reported()
    {
        var r = Parse("SessionId,Date\nS-1,2026-11-27\n");
        Assert.False(r.Ok);
        Assert.Contains("PageValues", r.Report.MissingColumns);
    }

    [Fact]
    public void Error_points_to_the_spreadsheet_row()
    {
        var bad = "S-2,2026-11-27,2,45.5,0,0,35,1250.8,0.01,0.03,18.5,Guest";
        var r = Parse(Header + "\n" + Good + "\n" + bad + "\n"); // 1=Header, 2=Good, 3=bad
        Assert.False(r.Ok);
        Assert.Contains(r.Report.Errors, e => e.Row == 3 && e.Column == "VisitorType");
    }

    [Fact]
    public void Rate_outside_zero_one_is_an_error()
    {
        var r = Parse(Header + "\nS-1,2026-11-27,2,45.5,0,0,35,1250.8,1.5,0.03,18.5,Returning_Visitor\n");
        Assert.Contains(r.Report.Errors, e => e.Column == "BounceRates");
    }

    [Fact]
    public void Decimal_comma_gets_a_helpful_message()
    {
        var row = "S-1,2026-11-27,2,45.5,0,0,35,1250.8,\"0,01\",0.03,18.5,Returning_Visitor";
        var r = Parse(Header + "\n" + row + "\n");
        Assert.Contains(r.Report.Errors, e => e.Column == "BounceRates" && e.Message.Contains("dot"));
    }

    [Fact]
    public void Semicolon_delimiter_is_detected()
    {
        var csv = (Header + "\n" + Good + "\n").Replace(',', ';');
        Assert.True(Parse(csv).Ok);
    }

    [Fact]
    public void Too_many_rows_is_flagged()
    {
        var r = Parse(Header + "\n" + Good + "\n" + Good + "\n", maxRows: 1);
        Assert.True(r.Report.TooManyRows);
        Assert.False(r.Ok);
    }

    [Fact]
    public void Header_only_file_is_not_ok()
    {
        var r = Parse(Header + "\n");
        Assert.False(r.Ok);
        Assert.Equal(0, r.Report.TotalRows);
    }
}

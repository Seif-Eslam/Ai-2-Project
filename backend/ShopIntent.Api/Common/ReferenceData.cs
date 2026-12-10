namespace ShopIntent.Api;

public class ModelMeta
{
    public string ModelName { get; set; } = "";
    public string ModelVersion { get; set; } = "";
    public double Threshold { get; set; }
}

public class DefaultsFile
{
    public Dictionary<string, double> Defaults { get; set; } = new();
    public Dictionary<string, Dictionary<string, double>> Ranges { get; set; } = new();
    public Dictionary<string, List<string>> Known { get; set; } = new();
}

public class ReferenceData
{
    static readonly JsonSerializerOptions J = new() { PropertyNameCaseInsensitive = true };

    public string ModelResultsJson { get; }
    public string RocJson { get; }
    public string ConfusionJson { get; }
    public string FeatureImportanceJson { get; }
    public string EdaJson { get; }
    public string DefaultsJson { get; }
    public ModelMeta Meta { get; }
    public DefaultsFile Defaults { get; }
    public string DataDir { get; }
    public IReadOnlyList<string> KnownMonths => Defaults.Known["Month"];

    public ReferenceData() : this(Path.Combine(AppContext.BaseDirectory, "Data")) { }

    public ReferenceData(string dataDir)
    {
        DataDir = dataDir;
        string Read(string file)
        {
            var path = Path.Combine(dataDir, file);
            if (!File.Exists(path))
                throw new FileNotFoundException($"Missing '{path}'. Copy the files exported by the notebook into the Data folder.");
            return File.ReadAllText(path, Encoding.UTF8);
        }

        ModelResultsJson = Read("model_results.json");
        RocJson = Read("roc.json");
        ConfusionJson = Read("confusion.json");
        FeatureImportanceJson = Read("feature_importance.json");
        EdaJson = Read("eda.json");
        DefaultsJson = Read("defaults.json");
        Meta = JsonSerializer.Deserialize<ModelMeta>(Read("model_meta.json"), J)!;
        Defaults = JsonSerializer.Deserialize<DefaultsFile>(DefaultsJson, J)!;
    }

    public int IdDefault(string col) => (int)Math.Round(Defaults.Defaults[col]);
    public double NumDefault(string col) => Defaults.Defaults[col];
}

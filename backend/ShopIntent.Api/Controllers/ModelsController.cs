namespace ShopIntent.Api;

[ApiController, Authorize, Route("api/models")]
public class ModelsController(ReferenceData refs) : ControllerBase
{
    [HttpGet("performance")]
    public IActionResult Performance() => Content(
        $"{{\"results\":{refs.ModelResultsJson},\"roc\":{refs.RocJson},\"confusion\":{refs.ConfusionJson}}}",
        "application/json");

    [HttpGet("feature-importance")]
    public IActionResult Importance() => Content(refs.FeatureImportanceJson, "application/json");
}

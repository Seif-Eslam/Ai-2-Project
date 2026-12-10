namespace ShopIntent.Api;

[ApiController, Authorize, Route("api/insights")]
public class InsightsController(ReferenceData refs) : ControllerBase
{
    [HttpGet("behavior")]
    public IActionResult Behavior() => Content(refs.EdaJson, "application/json");
}

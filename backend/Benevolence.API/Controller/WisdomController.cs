using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using Benevolence.API.Service;
using Benevolence.Shared.Models.DTO;
using Microsoft.AspNetCore.Mvc;

namespace Benevolence.API.Controller;

[ApiController]
[Route("api/wisdom")]
public sealed class WisdomController(IWisdomService service) : ControllerBase
{
    [HttpGet("all")]
    public async Task<ActionResult<IReadOnlyList<WisdomSummaryResponse>>> ListAll(CancellationToken cancellationToken) =>
        Ok(await service.ListAllAsync(cancellationToken));

    [HttpGet("further-reading")]
    public async Task<ActionResult<IReadOnlyList<FurtherReadingResponse>>> FurtherReading(CancellationToken cancellationToken) =>
        Ok(await service.ListFurtherReadingAsync(cancellationToken));

    [HttpGet]
    public async Task<ActionResult<PagedResponse<WisdomSummaryResponse>>> List(
        [FromQuery, StringLength(WisdomService.MaximumSearchLength)] string search = "",
        [FromQuery] Guid? authorId = null,
        [FromQuery] string category = "all",
        [FromQuery] string sort = "quoteEnglish",
        [FromQuery] string direction = "asc",
        [FromQuery, Range(1, int.MaxValue)] int page = 1,
        [FromQuery, Range(1, WisdomService.MaximumPageSize)] int pageSize = WisdomService.DefaultPageSize,
        CancellationToken cancellationToken = default)
    {
        try
        {
            return Ok(await service.ListAsync(search, authorId, category, sort, direction, page, pageSize, cancellationToken));
        }
        catch (ArgumentException error)
        {
            ModelState.AddModelError(error.ParamName ?? "query", error.Message);
            return ValidationProblem(ModelState);
        }
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<WisdomDetailResponse>> Get(Guid id, CancellationToken cancellationToken)
    {
        var wisdom = await service.GetAsync(id, cancellationToken);
        return wisdom is null ? NotFoundProblem<WisdomDetailResponse>() : Ok(wisdom);
    }

    [HttpPost]
    public async Task<ActionResult<WisdomDetailResponse>> Create(
        SaveWisdomRequest request, CancellationToken cancellationToken) =>
        Result(await service.CreateAsync(request, cancellationToken));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<WisdomDetailResponse>> Update(
        Guid id, UpdateWisdomRequest request, CancellationToken cancellationToken) =>
        Result(await service.UpdateAsync(id, request, cancellationToken));

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult<bool>> Delete(Guid id, CancellationToken cancellationToken) =>
        Result(await service.DeleteAsync(id, cancellationToken));

    [HttpPost("force-today")]
    public async Task<ActionResult<ForceTodayResponse>> ForceToday(
        ForceTodayRequest request, CancellationToken cancellationToken) =>
        Result(await service.ForceTodayAsync(request, cancellationToken));

    [HttpPost("submissions/{submissionId:guid}/accept")]
    public async Task<ActionResult<WisdomDetailResponse>> AcceptSubmission(
        Guid submissionId, AcceptSubmissionRequest request, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value, out var editorId)) return Unauthorized();
        return Result(await service.AcceptSubmissionAsync(editorId, submissionId, request, cancellationToken));
    }

    private ActionResult<T> Result<T>(WisdomOperationResult<T> result) => result.Status switch
    {
        WisdomOperationStatus.Succeeded => Ok(result.Value),
        WisdomOperationStatus.NotFound => NotFoundProblem<T>(),
        WisdomOperationStatus.Conflict => Problem(statusCode: 409, title: "Wisdom cannot be changed", detail: result.Error),
        WisdomOperationStatus.RecentConfirmationRequired => Problem(
            statusCode: 409,
            title: "Recent wisdom confirmation required",
            detail: result.Error),
        WisdomOperationStatus.Invalid => Problem(statusCode: 400, title: "Invalid wisdom", detail: result.Error),
        _ => Problem(statusCode: 500),
    };

    private ActionResult<T> NotFoundProblem<T>() =>
        Problem(statusCode: 404, title: "Wisdom not found", detail: "The wisdom or selected author no longer exists.");
}

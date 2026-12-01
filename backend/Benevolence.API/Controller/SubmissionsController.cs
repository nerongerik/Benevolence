using System.IdentityModel.Tokens.Jwt;
using Benevolence.API.Service;
using Benevolence.Shared.Models.DTO;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Benevolence.API.Controller;

[ApiController]
[Route("api/submissions")]
public sealed class SubmissionsController(ISubmissionService service) : ControllerBase
{
    [HttpPost]
    [AllowAnonymous]
    [EnableRateLimiting("submission")]
    [RequestSizeLimit(32 * 1024)]
    public async Task<ActionResult<SubmissionCreatedResponse>> Create(
        CreateSubmissionRequest request, CancellationToken cancellationToken)
    {
        var result = await service.CreateAsync(request, cancellationToken);
        return result.Status switch
        {
            SubmissionOperationStatus.Succeeded => StatusCode(StatusCodes.Status201Created, result.Value),
            SubmissionOperationStatus.Invalid => Problem(statusCode: 400, title: "Invalid contribution", detail: result.Error),
            SubmissionOperationStatus.NotFound => Problem(statusCode: 400, title: "Invalid contribution", detail: result.Error),
            _ => Problem(statusCode: 500),
        };
    }
}

[ApiController]
[Route("api/inbox")]
public sealed class InboxController(ISubmissionService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResponse<InboxItemResponse>>> List(
        [FromQuery] string direction = "desc",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = SubmissionService.DefaultPageSize,
        CancellationToken cancellationToken = default)
    {
        if (!TryEditorId(out var editorId)) return Unauthorized();
        try
        {
            return Ok(await service.ListInboxAsync(editorId, direction, page, pageSize, cancellationToken));
        }
        catch (ArgumentException error)
        {
            ModelState.AddModelError(error.ParamName ?? "query", error.Message);
            return ValidationProblem(ModelState);
        }
    }

    [HttpGet("{inboxId:guid}")]
    public async Task<ActionResult<InboxItemResponse>> Get(Guid inboxId, CancellationToken cancellationToken)
    {
        if (!TryEditorId(out var editorId)) return Unauthorized();
        var item = await service.GetInboxAsync(editorId, inboxId, cancellationToken);
        return item is null ? NotFound() : Ok(item);
    }

    [HttpPut("read")]
    public async Task<ActionResult<bool>> MarkRead(
        MarkInboxReadRequest request, CancellationToken cancellationToken)
    {
        if (!TryEditorId(out var editorId)) return Unauthorized();
        var result = await service.MarkReadAsync(editorId, request, cancellationToken);
        return result.Status == SubmissionOperationStatus.Succeeded
            ? Ok(true)
            : Problem(statusCode: 400, title: "Invalid Inbox acknowledgement", detail: result.Error);
    }

    [HttpDelete("{inboxId:guid}")]
    public async Task<ActionResult<bool>> Delete(Guid inboxId, CancellationToken cancellationToken)
    {
        if (!TryEditorId(out var editorId)) return Unauthorized();
        var result = await service.DeleteAsync(editorId, inboxId, cancellationToken);
        return result.Status == SubmissionOperationStatus.Succeeded ? Ok(true) : NotFound();
    }

    private bool TryEditorId(out Guid editorId) =>
        Guid.TryParse(User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value, out editorId);
}

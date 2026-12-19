using Benevolence.API.Service;
using Benevolence.Shared.Models.DTO;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Benevolence.API.Controller;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("consumer")]
[Route("api/consumers")]
public sealed class ConsumersController(IConsumerService service) : ControllerBase
{
    [HttpPut("{installationId:guid}")]
    [RequestSizeLimit(16 * 1024)]
    [ProducesResponseType<ConsumerStateResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ConsumerStateResponse>> Save(
        Guid installationId,
        SaveConsumerRequest request,
        CancellationToken cancellationToken)
    {
        if (installationId == Guid.Empty || installationId != request.InstallationId)
        {
            return Problem(statusCode: 400, title: "Invalid consumer", detail: "Route and request installation IDs must match and be nonempty.");
        }

        var result = await service.SaveAsync(request, cancellationToken);
        return result.Status switch
        {
            ConsumerOperationStatus.Succeeded => Ok(result.Value),
            ConsumerOperationStatus.Invalid => Problem(statusCode: 400, title: "Invalid consumer", detail: result.Error),
            ConsumerOperationStatus.Stale => Conflict(new { currentVersion = result.CurrentVersion }),
            ConsumerOperationStatus.TokenConflict => Problem(statusCode: 409, title: "Notification token conflict", detail: result.Error),
            _ => Problem(statusCode: 500),
        };
    }

    [HttpPut("{installationId:guid}/wisdom-preference")]
    [RequestSizeLimit(16 * 1024)]
    [ProducesResponseType<ConsumerWisdomPreferenceResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<ConsumerWisdomPreferenceResponse>> SaveWisdomPreference(
        Guid installationId,
        SaveConsumerWisdomPreferenceRequest request,
        CancellationToken cancellationToken)
    {
        if (installationId == Guid.Empty || installationId != request.InstallationId)
        {
            return Problem(statusCode: 400, title: "Invalid consumer", detail: "Route and request installation IDs must match and be nonempty.");
        }

        var result = await service.SaveWisdomPreferenceAsync(request, cancellationToken);
        return result.Status switch
        {
            ConsumerOperationStatus.Succeeded => Ok(result.Value),
            ConsumerOperationStatus.Invalid => Problem(statusCode: 400, title: "Invalid wisdom preference", detail: result.Error),
            ConsumerOperationStatus.Stale => Conflict(new { currentVersion = result.CurrentVersion }),
            _ => Problem(statusCode: 500),
        };
    }

    [HttpDelete("{installationId:guid}")]
    [RequestSizeLimit(16 * 1024)]
    [ProducesResponseType<ConsumerStateResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<ConsumerStateResponse>> OptOut(
        Guid installationId,
        OptOutConsumerRequest request,
        CancellationToken cancellationToken)
    {
        if (installationId == Guid.Empty || installationId != request.InstallationId)
        {
            return Problem(statusCode: 400, title: "Invalid consumer", detail: "Route and request installation IDs must match and be nonempty.");
        }

        var result = await service.OptOutAsync(request, cancellationToken);
        return result.Status switch
        {
            ConsumerOperationStatus.Succeeded => Ok(result.Value),
            ConsumerOperationStatus.Invalid => Problem(statusCode: 400, title: "Invalid consumer", detail: result.Error),
            ConsumerOperationStatus.Stale => Conflict(new { currentVersion = result.CurrentVersion }),
            ConsumerOperationStatus.TokenConflict => Problem(statusCode: 409, title: "Notification token conflict", detail: result.Error),
            _ => Problem(statusCode: 500),
        };
    }
}

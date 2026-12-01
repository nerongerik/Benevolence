using System.IdentityModel.Tokens.Jwt;
using Benevolence.API.Service;
using Benevolence.Shared.Models.DTO;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Benevolence.API.Controller;

[ApiController]
[Authorize]
[Route("api/auth")]
[RequestSizeLimit(4096)]
[ResponseCache(Location = ResponseCacheLocation.None, NoStore = true)]
public sealed class AuthController(IAuthService service) : ControllerBase
{
    [AllowAnonymous]
    [EnableRateLimiting("login")]
    [HttpPost("login")]
    [ProducesResponseType<TokenResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<TokenResponse>> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var response = await service.LoginAsync(request, cancellationToken);
        return response is null ? InvalidCredentials() : Ok(response);
    }

    [AllowAnonymous]
    [EnableRateLimiting("refresh")]
    [HttpPost("refresh")]
    [ProducesResponseType<TokenResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<TokenResponse>> Refresh(RefreshRequest request, CancellationToken cancellationToken)
    {
        var response = await service.RefreshAsync(request, cancellationToken);
        return response is null ? InvalidSession() : Ok(response);
    }

    [AllowAnonymous]
    [EnableRateLimiting("refresh")]
    [HttpPost("logout")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Logout(RefreshRequest request, CancellationToken cancellationToken) =>
        await service.LogoutAsync(request, cancellationToken) ? NoContent() : InvalidSession();

    [HttpGet("session")]
    [ProducesResponseType<CurrentEditorResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<CurrentEditorResponse>> Session(CancellationToken cancellationToken)
    {
        var subject = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
        if (!Guid.TryParse(subject, out var editorId))
        {
            return InvalidSession();
        }

        var editor = await service.GetCurrentEditorAsync(editorId, cancellationToken);
        return editor is null ? InvalidSession() : Ok(editor);
    }

    private UnauthorizedObjectResult InvalidCredentials() => Unauthorized(new ProblemDetails
    {
        Status = StatusCodes.Status401Unauthorized,
        Title = "Invalid credentials",
        Detail = "The username/email or password is incorrect.",
    });

    private UnauthorizedObjectResult InvalidSession() => Unauthorized(new ProblemDetails
    {
        Status = StatusCodes.Status401Unauthorized,
        Title = "Invalid session",
        Detail = "The editor session is not valid.",
    });
}

using System.ComponentModel.DataAnnotations;
using Benevolence.API.Service;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Benevolence.API.Controller;

[ApiController]
[AllowAnonymous]
[Route("api")]
public sealed class PublicContentController(IPublicContentService service) : ControllerBase
{
    [HttpGet("wisdom/daily")]
    [ProducesResponseType<DailyWisdomResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<DailyWisdomResponse>> GetDailyWisdom(
        [FromQuery] string? type = null,
        CancellationToken cancellationToken = default)
    {
        type = string.IsNullOrWhiteSpace(type) ? WisdomValues.UniversalCategory : type.Trim();
        if (!WisdomValues.AudienceTypes.Contains(type))
        {
            ModelState.AddModelError(nameof(type), "Type must be religious, universal, or everyday.");
            return ValidationProblem(ModelState);
        }
        var response = await service.GetDailyWisdomAsync(type, cancellationToken);
        return response is null
            ? Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "No current wisdom",
                detail: "No current wisdom selection is available.")
            : Ok(response);
    }

    [HttpGet("authors/autocomplete")]
    [ProducesResponseType<PagedResponse<AuthorAutocompleteResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<PagedResponse<AuthorAutocompleteResponse>>> AutocompleteAuthors(
        [FromQuery, StringLength(PublicContentService.MaximumSearchLength)] string search = "",
        [FromQuery, Range(1, int.MaxValue)] int page = 1,
        [FromQuery, Range(1, PublicContentService.MaximumPageSize)] int pageSize = PublicContentService.DefaultPageSize,
        CancellationToken cancellationToken = default) =>
        Ok(await service.SearchAuthorsAsync(search, page, pageSize, cancellationToken));
}

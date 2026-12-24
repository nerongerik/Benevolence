using System.ComponentModel.DataAnnotations;
using Benevolence.API.Service;
using Benevolence.Shared.Models.DTO;
using Microsoft.AspNetCore.Mvc;

namespace Benevolence.API.Controller;

[ApiController]
[Route("api/authors")]
public sealed class AuthorsController(IAuthorService service) : ControllerBase
{
    [HttpGet("all")]
    public async Task<ActionResult<IReadOnlyList<AuthorListItemResponse>>> ListAll(CancellationToken cancellationToken) =>
        Ok(await service.ListAllAsync(cancellationToken));

    [HttpGet]
    public async Task<ActionResult<PagedResponse<AuthorListItemResponse>>> List(
        [FromQuery, StringLength(AuthorService.MaximumSearchLength)] string search = "",
        [FromQuery] string usage = "all",
        [FromQuery] string sort = "nameEnglish",
        [FromQuery] string direction = "asc",
        [FromQuery, Range(1, int.MaxValue)] int page = 1,
        [FromQuery, Range(1, AuthorService.MaximumPageSize)] int pageSize = AuthorService.DefaultPageSize,
        CancellationToken cancellationToken = default)
    {
        try
        {
            return Ok(await service.ListAsync(search, usage, sort, direction, page, pageSize, cancellationToken));
        }
        catch (ArgumentException error)
        {
            ModelState.AddModelError(error.ParamName ?? "query", error.Message);
            return ValidationProblem(ModelState);
        }
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<AuthorDetailResponse>> Get(Guid id, CancellationToken cancellationToken)
    {
        var author = await service.GetAsync(id, cancellationToken);
        return author is null ? NotFoundProblem<AuthorDetailResponse>() : Ok(author);
    }

    [HttpPost("image-uploads")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<PreparedAuthorUploadsResponse>> PrepareCreate(
        PrepareAuthorUploadsRequest request, CancellationToken cancellationToken) =>
        Result(await service.PrepareCreateAsync(request, cancellationToken));

    [HttpPost]
    public async Task<ActionResult<AuthorDetailResponse>> Create(
        CreateAuthorRequest request, CancellationToken cancellationToken) =>
        Result(await service.CreateAsync(request, cancellationToken));

    [HttpPost("image-uploads/cancel")]
    public async Task<ActionResult<bool>> CancelCreate(
        CancelPreparedAuthorRequest request, CancellationToken cancellationToken) =>
        Result(await service.CancelCreateAsync(request, cancellationToken));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<AuthorDetailResponse>> Update(
        Guid id, UpdateAuthorRequest request, CancellationToken cancellationToken)
    {
        try
        {
            return Result(await service.UpdateAsync(id, request, cancellationToken));
        }
        catch (ArgumentException error)
        {
            ModelState.AddModelError(error.ParamName ?? "name", error.Message);
            return ValidationProblem(ModelState);
        }
    }

    [HttpPost("{id:guid}/image-uploads")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<IReadOnlyList<AuthorImageUploadResponse>>> CreateImageUploads(
        Guid id, CreateAuthorImageUploadsRequest request, CancellationToken cancellationToken) =>
        Result(await service.CreateImageUploadsAsync(id, request.Lengths, cancellationToken));

    [HttpPost("{id:guid}/image-uploads/complete")]
    public async Task<ActionResult<AuthorDetailResponse>> CompleteImageUploads(
        Guid id, AuthorImageUploadNumbersRequest request, CancellationToken cancellationToken) =>
        Result(await service.CompleteImageUploadsAsync(id, request.Numbers, cancellationToken));

    [HttpPost("{id:guid}/image-uploads/cancel")]
    public async Task<ActionResult<bool>> CancelImageUploads(
        Guid id, AuthorImageUploadNumbersRequest request, CancellationToken cancellationToken) =>
        Result(await service.CancelImageUploadsAsync(id, request.Numbers, cancellationToken));

    [HttpDelete("{id:guid}/images/{number:long}")]
    public async Task<ActionResult<RemoveAuthorImageResponse>> RemoveImage(Guid id, long number, CancellationToken cancellationToken) =>
        Result(await service.RemoveImageAsync(id, number, cancellationToken));

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult<bool>> Delete(Guid id, CancellationToken cancellationToken) =>
        Result(await service.DeleteAsync(id, cancellationToken));

    private ActionResult<T> Result<T>(AuthorOperationResult<T> result) => result.Status switch
    {
        AuthorOperationStatus.Succeeded => Ok(result.Value),
        AuthorOperationStatus.NotFound => NotFoundProblem<T>(),
        AuthorOperationStatus.Conflict => ConflictProblem<T>(result.Error),
        AuthorOperationStatus.Invalid => Problem(statusCode: 400, title: "Invalid author", detail: result.Error),
        AuthorOperationStatus.ProviderUnavailable => Problem(statusCode: 503, title: "Image storage unavailable", detail: result.Error),
        AuthorOperationStatus.CleanupUncertain => StatusCode(StatusCodes.Status202Accepted, result.Value),
        _ => Problem(statusCode: 500),
    };

    private ActionResult<T> NotFoundProblem<T>() =>
        Problem(statusCode: 404, title: "Author not found", detail: "The author no longer exists.");

    private ActionResult<T> ConflictProblem<T>(string? detail) =>
        Problem(statusCode: 409, title: "Author cannot be changed", detail: detail);
}

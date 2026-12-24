using System.ComponentModel.DataAnnotations;
using Benevolence.Shared.Models.Enums;

namespace Benevolence.Shared.Models.DTO;

public sealed record LoginRequest(
    [Required, StringLength(320, MinimumLength = 1)] string UsernameOrEmail,
    [Required, StringLength(256, MinimumLength = 1)] string Password);

public sealed record RefreshRequest(
    [Required, StringLength(200, MinimumLength = 1)] string RefreshToken);

public sealed record TokenResponse(
    string AccessToken,
    string RefreshToken,
    DateTime AccessTokenExpiresAtUtc);

public sealed record CurrentEditorResponse(
    Guid Id,
    string Username,
    string Email,
    Language Language);

public sealed record AuthorListItemResponse(
    Guid Id,
    string[] Name,
    IReadOnlyList<string> ImageUrls,
    int WisdomCount);

public sealed record AuthorImageResponse(long Number, string Url);

public sealed record AuthorDetailResponse(
    Guid Id,
    string[] Name,
    IReadOnlyList<AuthorImageResponse> Images);

public sealed record CreateAuthorImageUploadsRequest(
    [Required, MinLength(1), MaxLength(5)] IReadOnlyList<long> Lengths);

public sealed record AuthorImageUploadResponse(
    long Number,
    string UploadUrl,
    DateTime ExpiresAtUtc);

public sealed record AuthorImageUploadNumbersRequest(
    [Required, MinLength(1), MaxLength(5)] IReadOnlyList<long> Numbers);

public sealed record PrepareAuthorUploadsRequest(
    [Required, MinLength(2), MaxLength(2)] IReadOnlyList<string> Name,
    [Required, MinLength(1), MaxLength(5)] IReadOnlyList<long> Lengths);

public sealed record PreparedAuthorUploadsResponse(
    Guid AuthorId,
    string Binding,
    IReadOnlyList<AuthorImageUploadResponse> Uploads);

public sealed record CreateAuthorRequest(
    Guid AuthorId,
    [Required, MinLength(2), MaxLength(2)] IReadOnlyList<string> Name,
    [Required, MinLength(1), MaxLength(5)] IReadOnlyList<long> Numbers,
    [Required] string Binding);

public sealed record CancelPreparedAuthorRequest(
    Guid AuthorId,
    [Required, MinLength(1), MaxLength(5)] IReadOnlyList<long> Numbers,
    [Required] string Binding);

public sealed record RemoveAuthorImageResponse(bool Removed, bool CleanupUncertain);

public sealed record UpdateAuthorRequest(
    [Required, MinLength(2), MaxLength(2)] IReadOnlyList<string> Name);

public sealed record WisdomSummaryResponse(
    Guid Id,
    Guid AuthorId,
    string[] AuthorName,
    string[] Quote,
    string Category,
    string? ContributorName,
    bool IsCurrent,
    IReadOnlyList<string> CurrentCategories,
    IReadOnlyList<FurtherReadingResponse> FurtherReading);

public sealed record WisdomDetailResponse(
    Guid Id,
    Guid AuthorId,
    string[] AuthorName,
    string[] Quote,
    string[]? Elaboration,
    IReadOnlyList<FurtherReadingResponse> FurtherReading,
    string Category,
    string? ContributorName,
    bool IsCurrent);

public sealed record SaveWisdomRequest(
    Guid Id,
    Guid AuthorId,
    [Required, MinLength(2), MaxLength(2)] IReadOnlyList<string> Quote,
    IReadOnlyList<string>? Elaboration,
    [Required] IReadOnlyList<FurtherReadingResponse> FurtherReading,
    [Required] string Category);

public sealed record UpdateWisdomRequest(
    Guid AuthorId,
    [Required, MinLength(2), MaxLength(2)] IReadOnlyList<string> Quote,
    IReadOnlyList<string>? Elaboration,
    [Required] IReadOnlyList<FurtherReadingResponse> FurtherReading,
    [Required] string Category);

public sealed record ForceTodayResponse(Guid WisdomId, DateTime SelectedAtUtc);

public sealed record InboxItemResponse(
    Guid Id,
    Guid SubmissionId,
    DateTime Date,
    bool Read,
    string SigningName,
    string Email,
    Language Language,
    Guid? AuthorId,
    string? ProposedAuthorName,
    string Quote,
    string? Elaboration);

public sealed record MarkInboxReadRequest(IReadOnlyList<Guid> InboxEntryIds);

public sealed record AcceptSubmissionRequest(
    Guid WisdomId,
    Guid AuthorId,
    [Required, MinLength(2), MaxLength(2)] IReadOnlyList<string> Quote,
    IReadOnlyList<string>? Elaboration,
    [Required] IReadOnlyList<FurtherReadingResponse> FurtherReading,
    [Required] string Category);

public sealed record ForceTodayRequest(Guid WisdomId, bool Confirmed);

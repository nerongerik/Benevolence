using Benevolence.Shared.Models.Enums;

namespace Benevolence.Shared.Models.DTO;

public sealed record DailyWisdomResponse(
    string Audience,
    Guid Id,
    string[] Quote,
    string[]? Elaboration,
    string Category,
    IReadOnlyList<FurtherReadingResponse> FurtherReading,
    ContributorCreditResponse? Contributor,
    Guid AuthorId,
    string[] AuthorName,
    IReadOnlyList<string> AuthorImageUrls,
    SelectionMetadataResponse Selection);

public sealed record AuthorAutocompleteResponse(Guid Id, string[] Name);

public sealed record CreateSubmissionRequest(
    string SigningName,
    string Email,
    Language Language,
    Guid? AuthorId,
    string? ProposedAuthorName,
    string Quote,
    string? Elaboration);

public sealed record SubmissionCreatedResponse(Guid Id, DateTime SubmittedAtUtc);

public sealed record SaveConsumerRequest(
    Guid InstallationId,
    long MutationVersion,
    string? FcmToken,
    Language Language,
    short ReminderMinutes,
    string TimeZoneId,
    bool IsActive,
    string? WisdomPreference = null);

public sealed record ConsumerStateResponse(bool IsActive, long MutationVersion);

public sealed record OptOutConsumerRequest(Guid InstallationId, long MutationVersion);

public sealed record SaveConsumerWisdomPreferenceRequest(
    Guid InstallationId,
    long MutationVersion,
    string Preference);

public sealed record ConsumerWisdomPreferenceResponse(string Preference, long MutationVersion);

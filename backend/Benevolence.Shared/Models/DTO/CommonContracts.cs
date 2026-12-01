namespace Benevolence.Shared.Models.DTO;

public sealed record PagedResponse<T>(
    IReadOnlyList<T> Items,
    int Page,
    int PageSize,
    int TotalCount);

public sealed record FurtherReadingResponse(string? English, string? Serbian);

public sealed record ContributorCreditResponse(string SigningName);

public sealed record SelectionMetadataResponse(DateTime SelectedAtUtc);

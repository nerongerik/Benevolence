namespace Benevolence.Shared.Models;

public static class ContentRules
{
    public const int LanguageCount = 2;

    public static bool IsCompleteLocalizedText(IReadOnlyList<string>? value) =>
        value is { Count: LanguageCount } && value.All(item => !string.IsNullOrWhiteSpace(item));

    public static bool IsOptionalLocalizedText(IReadOnlyList<string>? value) =>
        value is null || IsCompleteLocalizedText(value);

    public static bool IsValidFurtherReading(IReadOnlyList<FurtherReading>? value) =>
        value is not null && value.All(item => item is not null && (
            !string.IsNullOrWhiteSpace(item.English) || !string.IsNullOrWhiteSpace(item.Serbian)));

    public static bool HasOneAuthorChoice(Guid? authorId, string? proposedAuthorName) =>
        authorId.HasValue != !string.IsNullOrWhiteSpace(proposedAuthorName);
}

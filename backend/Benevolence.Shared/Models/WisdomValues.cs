namespace Benevolence.Shared.Models;

public static class WisdomValues
{
    public const string ReligiousCategory = "religious";
    public const string EverydayCategory = "everyday";
    public const string UniversalCategory = "universal";
    public const int MaximumQuoteLength = 2000;
    public const int MaximumElaborationLength = 10000;
    public const int MaximumFurtherReadingEntries = 20;
    public const int MaximumFurtherReadingLength = 1000;

    public static readonly IReadOnlySet<string> Categories = new HashSet<string>(StringComparer.Ordinal)
    {
        ReligiousCategory,
        EverydayCategory,
        UniversalCategory,
    };

    public static readonly IReadOnlyList<string> AudienceTypes =
        [ReligiousCategory, UniversalCategory, EverydayCategory];

    public static bool IsEligible(string audienceType, string category) => audienceType switch
    {
        ReligiousCategory => category is ReligiousCategory or UniversalCategory,
        UniversalCategory => Categories.Contains(category),
        EverydayCategory => category is UniversalCategory or EverydayCategory,
        _ => false,
    };
}

public sealed record SelectionSettings(
    int ReligiousRecentsCapacity,
    int UniversalRecentsCapacity,
    int EverydayRecentsCapacity)
{
    public int CapacityFor(string audienceType) => audienceType switch
    {
        WisdomValues.ReligiousCategory => ReligiousRecentsCapacity,
        WisdomValues.UniversalCategory => UniversalRecentsCapacity,
        WisdomValues.EverydayCategory => EverydayRecentsCapacity,
        _ => throw new ArgumentOutOfRangeException(nameof(audienceType)),
    };
}

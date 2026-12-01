using Benevolence.Shared.Models.Enums;

namespace Benevolence.Shared.Models;

public sealed class Submission
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string SigningName { get; set; }
    public required string Email { get; set; }
    public DateTime SubmittedAtUtc { get; set; } = DateTime.UtcNow;
    public Language Language { get; set; }
    public Guid? AuthorId { get; set; }
    public string? ProposedAuthorName { get; set; }
    public required string Quote { get; set; }
    public string? Elaboration { get; set; }

    public Author? Author { get; set; }
    public List<Inbox> InboxEntries { get; set; } = [];
}

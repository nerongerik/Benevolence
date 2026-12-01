namespace Benevolence.Shared.Models;

public sealed class Inbox
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EditorId { get; set; }
    public Guid SubmissionId { get; set; }
    public DateTime Date { get; set; } = DateTime.UtcNow;
    public bool Read { get; set; }

    public Editor Editor { get; set; } = null!;
    public Submission Submission { get; set; } = null!;
}

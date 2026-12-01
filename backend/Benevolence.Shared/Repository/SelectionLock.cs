using Benevolence.Shared.Data;
using Microsoft.EntityFrameworkCore;

namespace Benevolence.Shared.Repository;

public static class SelectionLock
{
    public static Task AcquireAsync(BenevolenceContext context, CancellationToken cancellationToken) =>
        context.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(0, 0)", cancellationToken);
}

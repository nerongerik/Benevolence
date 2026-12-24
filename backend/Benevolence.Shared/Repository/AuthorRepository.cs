using System.Data;
using Benevolence.Shared.Data;
using Benevolence.Shared.Models;
using Benevolence.Shared.Models.DTO;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Benevolence.Shared.Repository;

public enum AuthorMutationStatus
{
    Succeeded,
    NotFound,
    Conflict,
}

public sealed record RemovedAuthor(AuthorMutationStatus Status, IReadOnlyList<AuthorImage> Images);
public sealed record RemovedAuthorImage(AuthorMutationStatus Status, AuthorImage? Image);

public interface IAuthorRepository
{
    Task<IReadOnlyList<AuthorListItemResponse>> ListAllAsync(CancellationToken cancellationToken);
    Task<(IReadOnlyList<AuthorListItemResponse> Items, int TotalCount)> ListAsync(
        string search, string usage, string sort, bool descending, int page, int pageSize, CancellationToken cancellationToken);
    Task<Author?> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<AuthorMutationStatus> CreateAsync(Author author, CancellationToken cancellationToken);
    Task<AuthorMutationStatus> UpdateNameAsync(Guid id, string[] name, CancellationToken cancellationToken);
    Task<long?> AllocateImageNumbersAsync(Guid id, int count, CancellationToken cancellationToken);
    Task<AuthorMutationStatus> AddImagesAsync(Guid id, IReadOnlyList<AuthorImage> images, CancellationToken cancellationToken);
    Task<RemovedAuthorImage> RemoveImageAsync(Guid id, long number, CancellationToken cancellationToken);
    Task<RemovedAuthor> DeleteAsync(Guid id, CancellationToken cancellationToken);
    Task<bool> ReferencesAnyImageAsync(Guid id, IReadOnlyCollection<string> keys, CancellationToken cancellationToken);
    Task<IAsyncDisposable> AcquireImageLockAsync(Guid id, CancellationToken cancellationToken);
}

public sealed class AuthorRepository(BenevolenceContext context) : IAuthorRepository
{
    public async Task<IReadOnlyList<AuthorListItemResponse>> ListAllAsync(CancellationToken cancellationToken)
    {
        var rows = await context.Authors.AsNoTracking()
            .OrderBy(author => author.Name[0]).ThenBy(author => author.Id)
            .Select(author => new
            {
                author.Id,
                author.Name,
                author.Images,
                WisdomCount = author.Wisdoms.Count,
            })
            .ToListAsync(cancellationToken);
        return rows.Select(author => new AuthorListItemResponse(
            author.Id, author.Name, author.Images.Select(image => image.Url).ToArray(), author.WisdomCount)).ToArray();
    }

    public async Task<(IReadOnlyList<AuthorListItemResponse> Items, int TotalCount)> ListAsync(
        string search, string usage, string sort, bool descending, int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = context.Authors.AsNoTracking();
        if (search.Length > 0)
        {
            var pattern = $"%{PublicContentRepository.EscapeLikePattern(search)}%";
            query = query.Where(author =>
                EF.Functions.ILike(author.Name[0], pattern, "\\") ||
                EF.Functions.ILike(author.Name[1], pattern, "\\"));
        }

        query = usage switch
        {
            "used" => query.Where(author => author.Wisdoms.Any()),
            "unused" => query.Where(author => !author.Wisdoms.Any()),
            _ => query,
        };

        var totalCount = await query.CountAsync(cancellationToken);
        query = (sort, descending) switch
        {
            ("nameSerbian", true) => query.OrderByDescending(author => author.Name[1]).ThenByDescending(author => author.Id),
            ("nameSerbian", false) => query.OrderBy(author => author.Name[1]).ThenBy(author => author.Id),
            (_, true) => query.OrderByDescending(author => author.Name[0]).ThenByDescending(author => author.Id),
            _ => query.OrderBy(author => author.Name[0]).ThenBy(author => author.Id),
        };

        var offset = (long)(page - 1) * pageSize;
        if (offset >= totalCount) return ([], totalCount);
        var rows = await query.Skip((int)offset).Take(pageSize)
            .Select(author => new
            {
                author.Id,
                author.Name,
                author.Images,
                WisdomCount = author.Wisdoms.Count,
            })
            .ToListAsync(cancellationToken);
        var items = rows.Select(author => new AuthorListItemResponse(
            author.Id,
            author.Name,
            author.Images.Select(image => image.Url).ToArray(),
            author.WisdomCount)).ToArray();
        return (items, totalCount);
    }

    public Task<Author?> GetAsync(Guid id, CancellationToken cancellationToken) =>
        context.Authors.AsNoTracking().SingleOrDefaultAsync(author => author.Id == id, cancellationToken);

    public Task<AuthorMutationStatus> CreateAsync(Author author, CancellationToken cancellationToken)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            var existing = await context.Authors.AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == author.Id, cancellationToken);
            if (existing is not null)
            {
                return Matches(existing, author) ? AuthorMutationStatus.Succeeded : AuthorMutationStatus.Conflict;
            }

            context.Authors.Add(author);
            await context.SaveChangesAsync(cancellationToken);
            return AuthorMutationStatus.Succeeded;
        });
    }

    public Task<AuthorMutationStatus> UpdateNameAsync(Guid id, string[] name, CancellationToken cancellationToken) =>
        WithLockedAuthorAsync(id, author =>
        {
            author.Name = name;
            return AuthorMutationStatus.Succeeded;
        }, cancellationToken);

    public async Task<long?> AllocateImageNumbersAsync(Guid id, int count, CancellationToken cancellationToken)
    {
        var connection = context.Database.GetDbConnection();
        var close = connection.State == ConnectionState.Closed;
        if (close) await connection.OpenAsync(cancellationToken);
        try
        {
            await using var command = connection.CreateCommand();
            command.CommandText = """
                UPDATE "Authors"
                SET "LastImageNumber" = "LastImageNumber" + @count
                WHERE "Id" = @id
                RETURNING "LastImageNumber"
                """;
            var countParameter = command.CreateParameter();
            countParameter.ParameterName = "count";
            countParameter.Value = count;
            command.Parameters.Add(countParameter);
            var idParameter = command.CreateParameter();
            idParameter.ParameterName = "id";
            idParameter.Value = id;
            command.Parameters.Add(idParameter);
            var result = await command.ExecuteScalarAsync(cancellationToken);
            return result is long value ? value : null;
        }
        finally
        {
            if (close) await connection.CloseAsync();
        }
    }

    public Task<AuthorMutationStatus> AddImagesAsync(Guid id, IReadOnlyList<AuthorImage> images, CancellationToken cancellationToken) =>
        WithLockedAuthorAsync(id, author =>
        {
            var existingKeys = author.Images.Select(image => image.Key).ToHashSet(StringComparer.Ordinal);
            if (images.All(image => existingKeys.Contains(image.Key))) return AuthorMutationStatus.Succeeded;
            if (images.Any(image => existingKeys.Contains(image.Key)))
            {
                return AuthorMutationStatus.Conflict;
            }
            author.Images.AddRange(images);
            return AuthorMutationStatus.Succeeded;
        }, cancellationToken);

    public async Task<RemovedAuthorImage> RemoveImageAsync(Guid id, long number, CancellationToken cancellationToken)
    {
        AuthorImage? removed = null;
        var status = await WithLockedAuthorAsync(id, author =>
        {
            var key = $"{id:D}/{number}.png";
            removed = author.Images.SingleOrDefault(image => image.Key == key);
            if (removed is null) return AuthorMutationStatus.NotFound;
            if (author.Images.Count == 1) return AuthorMutationStatus.Conflict;
            author.Images.Remove(removed);
            return AuthorMutationStatus.Succeeded;
        }, cancellationToken);
        return new RemovedAuthorImage(status, status == AuthorMutationStatus.Succeeded ? removed : null);
    }

    public async Task<RemovedAuthor> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        IReadOnlyList<AuthorImage> images = [];
        try
        {
            var status = await WithLockedAuthorAsync(id, author =>
            {
                images = author.Images.ToArray();
                context.Authors.Remove(author);
                return AuthorMutationStatus.Succeeded;
            }, cancellationToken);
            return new RemovedAuthor(status, status == AuthorMutationStatus.Succeeded ? images : []);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException postgres &&
            postgres.SqlState is PostgresErrorCodes.ForeignKeyViolation or PostgresErrorCodes.RestrictViolation)
        {
            return new RemovedAuthor(AuthorMutationStatus.Conflict, []);
        }
    }

    public async Task<bool> ReferencesAnyImageAsync(Guid id, IReadOnlyCollection<string> keys, CancellationToken cancellationToken)
    {
        var images = await context.Authors.AsNoTracking()
            .Where(author => author.Id == id)
            .Select(author => author.Images)
            .SingleOrDefaultAsync(cancellationToken);
        return images is not null && images.Any(image => keys.Contains(image.Key));
    }

    public async Task<IAsyncDisposable> AcquireImageLockAsync(Guid id, CancellationToken cancellationToken)
    {
        var connection = new NpgsqlConnection(context.Database.GetConnectionString());
        try
        {
            await connection.OpenAsync(cancellationToken);
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT pg_advisory_lock(@first, @second)";
            var bytes = id.ToByteArray();
            var first = BitConverter.ToInt32(bytes, 0);
            var second = BitConverter.ToInt32(bytes, 4);
            command.Parameters.AddWithValue("first", first);
            command.Parameters.AddWithValue("second", second);
            await command.ExecuteNonQueryAsync(cancellationToken);
            return new AdvisoryLock(connection, first, second);
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    private sealed class AdvisoryLock(NpgsqlConnection connection, int first, int second) : IAsyncDisposable
    {
        public async ValueTask DisposeAsync()
        {
            try
            {
                await using var command = connection.CreateCommand();
                command.CommandText = "SELECT pg_advisory_unlock(@first, @second)";
                command.Parameters.AddWithValue("first", first);
                command.Parameters.AddWithValue("second", second);
                await command.ExecuteNonQueryAsync(CancellationToken.None);
            }
            finally
            {
                await connection.DisposeAsync();
            }
        }
    }

    private async Task<AuthorMutationStatus> WithLockedAuthorAsync(
        Guid id,
        Func<Author, AuthorMutationStatus> mutate,
        CancellationToken cancellationToken)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
            var author = await context.Authors
                .FromSqlInterpolated($"SELECT * FROM \"Authors\" WHERE \"Id\" = {id} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            if (author is null) return AuthorMutationStatus.NotFound;
            var status = mutate(author);
            if (status == AuthorMutationStatus.Succeeded)
            {
                await context.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            return status;
        });
    }

    private static bool Matches(Author existing, Author requested) =>
        existing.LastImageNumber == requested.LastImageNumber &&
        existing.Name.SequenceEqual(requested.Name) &&
        existing.Images.SequenceEqual(requested.Images);
}

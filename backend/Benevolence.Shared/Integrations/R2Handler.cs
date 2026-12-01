using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;

namespace Benevolence.Shared.Integrations;

public sealed record R2Settings(
    string ServiceUrl,
    string AccessKeyId,
    string SecretAccessKey,
    string Bucket,
    string PublicBaseUrl)
{
    public string PublicUrl(string key) => $"{PublicBaseUrl.TrimEnd('/')}/{key}";
}

public interface IR2Handler
{
    Task<PresignedUpload> CreateUploadUrlAsync(string key, CancellationToken cancellationToken);
    Task<byte[]> DownloadAsync(string key, long maximumBytes, CancellationToken cancellationToken);
    Task DeleteAsync(string key, CancellationToken cancellationToken);
}

public sealed record PresignedUpload(string Url, DateTime ExpiresAtUtc);

public sealed class R2Handler(R2Settings settings) : IR2Handler, IDisposable
{
    private static readonly TimeSpan OperationTimeout = TimeSpan.FromSeconds(30);
    private readonly AmazonS3Client? client = CreateClient(settings);

    public async Task<PresignedUpload> CreateUploadUrlAsync(string key, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(OperationTimeout);
        var expiresAtUtc = DateTime.UtcNow.AddMinutes(15);
        var request = new GetPreSignedUrlRequest
        {
            BucketName = settings.Bucket,
            Key = key,
            Verb = HttpVerb.PUT,
            Expires = expiresAtUtc,
            ContentType = "image/png",
        };
        request.Headers["If-None-Match"] = "*";
        var url = await RequiredClient().GetPreSignedURLAsync(request).WaitAsync(timeout.Token);
        return new PresignedUpload(url, expiresAtUtc);
    }

    public async Task<byte[]> DownloadAsync(string key, long maximumBytes, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(OperationTimeout);
        using var response = await RequiredClient().GetObjectAsync(new GetObjectRequest
        {
            BucketName = settings.Bucket,
            Key = key,
        }, timeout.Token);
        using var content = new MemoryStream();
        var buffer = new byte[81920];
        while (true)
        {
            var read = await response.ResponseStream.ReadAsync(buffer, timeout.Token);
            if (read == 0) break;
            if (content.Length + read > maximumBytes) throw new InvalidDataException("The R2 object exceeds the allowed size.");
            await content.WriteAsync(buffer.AsMemory(0, read), timeout.Token);
        }
        return content.ToArray();
    }

    public async Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(OperationTimeout);
        await RequiredClient().DeleteObjectAsync(new DeleteObjectRequest
        {
            BucketName = settings.Bucket,
            Key = key,
        }, timeout.Token);
    }

    private AmazonS3Client RequiredClient() => client ?? throw new InvalidOperationException(
        "R2 ServiceUrl, AccessKeyId, and SecretAccessKey must be configured for author image mutations.");

    private static AmazonS3Client? CreateClient(R2Settings value)
    {
        if (string.IsNullOrWhiteSpace(value.ServiceUrl) ||
            string.IsNullOrWhiteSpace(value.AccessKeyId) ||
            string.IsNullOrWhiteSpace(value.SecretAccessKey))
        {
            return null;
        }

        return new AmazonS3Client(
            new BasicAWSCredentials(value.AccessKeyId, value.SecretAccessKey),
            new AmazonS3Config
            {
                ServiceURL = value.ServiceUrl,
                ForcePathStyle = true,
                Timeout = OperationTimeout,
            });
    }

    public void Dispose() => client?.Dispose();
}

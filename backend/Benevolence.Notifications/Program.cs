using Benevolence.Shared.Data;
using Benevolence.Shared.Integrations;
using Benevolence.Shared.Models;
using Benevolence.Shared.Repository;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;

return await NotificationsProgram.RunAsync(args);

public static class NotificationsProgram
{
    private static readonly TimeSpan OperationTimeout = TimeSpan.FromMinutes(10);

    public static async Task<int> RunAsync(string[] args)
    {
        HostApplicationBuilder builder;
        try
        {
            builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
            {
                Args = args,
                ContentRootPath = AppContext.BaseDirectory,
            });
            Configure(builder);
        }
        catch (Exception error) when (error is InvalidOperationException or ArgumentException)
        {
            Console.Error.WriteLine($"Notification worker configuration is invalid ({error.GetType().Name}): {error.Message}");
            return 2;
        }

        using var host = builder.Build();
        var logger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Benevolence.Notifications");
        using var timeout = new CancellationTokenSource(OperationTimeout);
        using var interrupted = new CancellationTokenSource();
        ConsoleCancelEventHandler cancel = (_, eventArgs) =>
        {
            eventArgs.Cancel = true;
            interrupted.Cancel();
        };
        Console.CancelKeyPress += cancel;
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(timeout.Token, interrupted.Token);

        try
        {
            logger.LogInformation("Half-hourly notification delivery started");
            using var scope = host.Services.CreateScope();
            var result = await scope.ServiceProvider.GetRequiredService<NotificationJob>().RunAsync(cancellation.Token);
            if (result.Status == NotificationRunStatus.MidnightOwnedByDaily)
            {
                logger.LogInformation("UTC-midnight half-hour belongs to the daily worker; no notification was sent");
                return 0;
            }
            var delivery = result.Delivery!;
            logger.LogInformation(
                "Notification delivery considered {ActiveCount} active registrations; due {DueCount}, attempted {AttemptedCount}, succeeded {SuccessCount}, unregistered {UnregisteredCount}, failed {FailureCount}, invalid time zones {InvalidTimeZoneCount}, missing audience selections {MissingSelectionCount}",
                delivery.ActiveRecipients,
                delivery.DueRecipients,
                delivery.Attempted,
                delivery.Succeeded,
                delivery.Unregistered,
                delivery.Failed,
                delivery.InvalidTimeZones,
                delivery.MissingCurrentSelections);
            return delivery.HasOperationalFailure ? 1 : 0;
        }
        catch (OperationCanceledException) when (cancellation.IsCancellationRequested)
        {
            logger.LogError("Notification delivery was cancelled or exceeded its ten-minute operational limit");
            return 1;
        }
        catch (Exception error)
        {
            logger.LogError("Notification delivery failed with {ErrorType}", error.GetType().Name);
            return 1;
        }
        finally
        {
            Console.CancelKeyPress -= cancel;
        }
    }

    private static void Configure(HostApplicationBuilder builder)
    {
        var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("Missing required configuration: ConnectionStrings:DefaultConnection.");

        NpgsqlConnectionStringBuilder connection;
        try
        {
            connection = new NpgsqlConnectionStringBuilder(connectionString);
        }
        catch (ArgumentException)
        {
            throw new InvalidOperationException("ConnectionStrings:DefaultConnection is not a valid Npgsql connection string.");
        }

        var runtimeUsername = builder.Configuration["Database:RuntimeUsername"];
        if (string.IsNullOrWhiteSpace(runtimeUsername))
            throw new InvalidOperationException("Missing required configuration: Database:RuntimeUsername.");
        if (string.Equals(connection.Username, "benevolence_owner", StringComparison.Ordinal) ||
            !string.Equals(connection.Username, runtimeUsername, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                "ConnectionStrings:DefaultConnection must use the configured runtime application role.");
        }

        builder.Services.AddDbContext<BenevolenceContext>(options =>
            options.UseNpgsql(connectionString, npgsql => npgsql.EnableRetryOnFailure(
                maxRetryCount: 3,
                maxRetryDelay: TimeSpan.FromSeconds(5),
                errorCodesToAdd: null)));
        builder.Services.AddScoped<INotificationRepository, NotificationRepository>();
        builder.Services.AddScoped<IWisdomNotificationDelivery, WisdomNotificationDelivery>();
        builder.Services.AddScoped<NotificationJob>();
        builder.Services.AddSingleton(FirebaseNotificationFactory.Create(builder.Configuration));
        builder.Services.AddSingleton(TimeProvider.System);
    }
}

public enum NotificationRunStatus
{
    Delivered,
    MidnightOwnedByDaily,
}

public sealed record NotificationRunResult(
    NotificationRunStatus Status,
    NotificationDeliverySummary? Delivery = null);

public sealed class NotificationJob(
    IWisdomNotificationDelivery delivery,
    TimeProvider timeProvider)
{
    public async Task<NotificationRunResult> RunAsync(CancellationToken cancellationToken)
    {
        var capturedUtc = timeProvider.GetUtcNow();
        if (NotificationSchedule.IsUtcMidnightSlot(capturedUtc))
            return new NotificationRunResult(NotificationRunStatus.MidnightOwnedByDaily);

        var summary = await delivery.DeliverAsync(capturedUtc, cancellationToken);
        return new NotificationRunResult(NotificationRunStatus.Delivered, summary);
    }
}

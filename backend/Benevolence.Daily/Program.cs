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

return await DailyProgram.RunAsync(args);

public static class DailyProgram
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
            Console.Error.WriteLine($"Daily selection configuration is invalid ({error.GetType().Name}): {error.Message}");
            return 2;
        }

        using var host = builder.Build();
        var logger = host.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Benevolence.Daily");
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
            logger.LogInformation("Daily selection started");
            using var scope = host.Services.CreateScope();
            var result = await scope.ServiceProvider.GetRequiredService<DailySelectionJob>().RunAsync(cancellation.Token);
            switch (result.Selection.Status)
            {
                case DailySelectionStatus.Selected:
                    logger.LogInformation("Completed three-audience daily selection at {SelectedAtUtc}",
                        result.Selection.Selections?.Max(item => item.SelectedAtUtc));
                    break;
                case DailySelectionStatus.Preserved:
                    logger.LogInformation("Preserved all three audience selections");
                    break;
                case DailySelectionStatus.NoContent:
                    logger.LogInformation("No wisdom content exists; no selection was made");
                    return 0;
                default:
                    logger.LogError("Daily selection state is invalid: {Reason}", result.Selection.Error);
                    return 2;
            }

            if (result.NotificationSlotSkipped)
            {
                logger.LogWarning("Daily selection completed outside the UTC-midnight half-hour; notification delivery was skipped without catch-up");
                return 0;
            }

            var delivery = result.Delivery!;
            logger.LogInformation(
                "Midnight notification delivery considered {ActiveCount} active registrations; due {DueCount}, attempted {AttemptedCount}, succeeded {SuccessCount}, unregistered {UnregisteredCount}, failed {FailureCount}, invalid time zones {InvalidTimeZoneCount}, missing audience selections {MissingSelectionCount}",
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
            logger.LogError("Daily selection or midnight delivery was cancelled or exceeded its ten-minute operational limit");
            return 1;
        }
        catch (Exception error)
        {
            logger.LogError("Daily selection failed with {ErrorType}", error.GetType().Name);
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

        var selectionSettings = new SelectionSettings(
            Capacity("ReligiousRecentsCapacity"),
            Capacity("UniversalRecentsCapacity"),
            Capacity("EverydayRecentsCapacity"));

        int Capacity(string key)
        {
            if (!int.TryParse(builder.Configuration[$"Selection:{key}"], out var capacity) || capacity is < 1 or > 1000)
                throw new InvalidOperationException($"Selection:{key} must be an integer from 1 through 1000.");
            return capacity;
        }

        builder.Services.AddDbContext<BenevolenceContext>(options =>
            options.UseNpgsql(connectionString, npgsql => npgsql.EnableRetryOnFailure(
                maxRetryCount: 3,
                maxRetryDelay: TimeSpan.FromSeconds(5),
                errorCodesToAdd: null)));
        builder.Services.AddScoped<IDailySelectionRepository, DailySelectionRepository>();
        builder.Services.AddScoped<INotificationRepository, NotificationRepository>();
        builder.Services.AddScoped<IWisdomNotificationDelivery, WisdomNotificationDelivery>();
        builder.Services.AddScoped<DailySelectionJob>();
        builder.Services.AddSingleton(FirebaseNotificationFactory.Create(builder.Configuration));
        builder.Services.AddSingleton(selectionSettings);
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddSingleton(Random.Shared);
    }
}

public sealed class DailySelectionJob(
    IDailySelectionRepository repository,
    IWisdomNotificationDelivery delivery,
    SelectionSettings settings,
    TimeProvider timeProvider,
    Random random)
{
    public async Task<DailyJobResult> RunAsync(CancellationToken cancellationToken)
    {
        var notificationInstant = timeProvider.GetUtcNow();
        var selection = await repository.SelectAsync(
            settings,
            () => timeProvider.GetUtcNow().UtcDateTime,
            random,
            cancellationToken);
        if (selection.Status is not (DailySelectionStatus.Selected or DailySelectionStatus.Preserved))
        {
            return new DailyJobResult(selection);
        }
        if (!NotificationSchedule.IsUtcMidnightSlot(notificationInstant))
            return new DailyJobResult(selection, NotificationSlotSkipped: true);

        var summary = await delivery.DeliverAsync(notificationInstant, cancellationToken);
        return new DailyJobResult(selection, summary);
    }
}

public sealed record DailyJobResult(
    DailySelectionResult Selection,
    NotificationDeliverySummary? Delivery = null,
    bool NotificationSlotSkipped = false);

using System.Net;
using System.Net.Http.Json;
using Benevolence.Shared.Models.Enums;

namespace Benevolence.API.Service;

public sealed record BrevoSettings(string ApiKey, string FromEmail, string FromName);

public interface IEmailSender
{
    Task SendAsync(string recipient, string subject, string html, CancellationToken cancellationToken);
}

public sealed class BrevoEmailSender(HttpClient client, BrevoSettings settings) : IEmailSender
{
    public async Task SendAsync(string recipient, string subject, string html, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "v3/smtp/email");
        request.Headers.Add("api-key", settings.ApiKey);
        request.Content = JsonContent.Create(new
        {
            sender = new { email = settings.FromEmail, name = settings.FromName },
            to = new[] { new { email = recipient } },
            subject,
            htmlContent = html,
        });
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HttpRequestException("Brevo rejected the transactional email request.", null, response.StatusCode);
        }
    }
}

public static class ContributionEmails
{
    public static (string Subject, string Html) NewSubmission(string signingName, string email, string quote)
    {
        var name = WebUtility.HtmlEncode(signingName);
        var address = WebUtility.HtmlEncode(email);
        var text = WebUtility.HtmlEncode(quote);
        return ("New Contribution!", $"<p>{name} &lt;{address}&gt;</p><blockquote>{text}</blockquote>");
    }

    public static (string Subject, string Html) Accepted(Language language, string signingName, string quote)
    {
        var name = WebUtility.HtmlEncode(signingName);
        var text = WebUtility.HtmlEncode(quote);
        return language == Language.SerbianCyrillic
            ? ("Ваш допринос је прихваћен", $"<p>Хвала, {name}. Прихваћен је ваш допринос:</p><blockquote>{text}</blockquote>")
            : ("Your contribution was accepted", $"<p>Thank you, {name}. Your contribution was accepted:</p><blockquote>{text}</blockquote>");
    }
}

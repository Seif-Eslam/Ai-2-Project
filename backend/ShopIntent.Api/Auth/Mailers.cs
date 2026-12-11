namespace ShopIntent.Api;

public interface IMailer
{
    Task SendAsync(string to, string subject, string body, CancellationToken ct);
}

public class ConsoleMailer(ILogger<ConsoleMailer> log) : IMailer
{
    public Task SendAsync(string to, string subject, string body, CancellationToken ct)
    {
        log.LogWarning("EMAIL (console mode) to {To} | {Subject} | {Body}", to, subject, body);
        return Task.CompletedTask;
    }
}

public class SmtpMailer(IOptions<EmailOptions> opt) : IMailer
{
    public async Task SendAsync(string to, string subject, string body, CancellationToken ct)
    {
        var o = opt.Value;
        var msg = new MimeKit.MimeMessage();
        msg.From.Add(new MimeKit.MailboxAddress(o.FromName, o.From));
        msg.To.Add(MimeKit.MailboxAddress.Parse(to));
        msg.Subject = subject;
        msg.Body = new MimeKit.TextPart("plain") { Text = body };

        using var client = new MailKit.Net.Smtp.SmtpClient { Timeout = 15000 };
        var sec = o.Port == 465
            ? MailKit.Security.SecureSocketOptions.SslOnConnect
            : MailKit.Security.SecureSocketOptions.StartTls;
        await client.ConnectAsync(o.Host, o.Port, sec, ct);
        await client.AuthenticateAsync(o.User, o.Password, ct);
        await client.SendAsync(msg, ct);
        await client.DisconnectAsync(true, ct);
    }
}

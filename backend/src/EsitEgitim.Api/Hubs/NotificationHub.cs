using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace EsitEgitim.Api.Hubs;

/// <summary>
/// Sunucudan istemciye anlık bildirimler. Bağlantı: /hubs/notifications?access_token=JWT
/// Olaylar: questionOffered, offerWithdrawn, questionUpdated, presenceChanged.
/// </summary>
[Authorize]
public class NotificationHub : Hub;

/// <summary>SignalR kullanıcı kimliği = token'daki "sub" (kullanıcı Id).</summary>
public class SubClaimUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection) =>
        connection.User?.FindFirst(AppClaims.UserId)?.Value;
}

public class SignalRNotifier(IHubContext<NotificationHub> hub, ILogger<SignalRNotifier> logger) : INotifier
{
    public Task QuestionOfferedAsync(Guid volunteerId, IncomingOfferDto offer) =>
        SendAsync(volunteerId, "questionOffered", offer);

    public Task OfferWithdrawnAsync(Guid volunteerId, Guid offerId, string reason) =>
        SendAsync(volunteerId, "offerWithdrawn", new { offerId, reason });

    public Task QuestionUpdatedAsync(Guid userId, QuestionDto question) =>
        SendAsync(userId, "questionUpdated", question);

    public Task PresenceChangedAsync(Guid volunteerId, PresenceStatus presence) =>
        SendAsync(volunteerId, "presenceChanged", new { presence });

    private async Task SendAsync(Guid userId, string method, object payload)
    {
        try
        {
            await hub.Clients.User(userId.ToString()).SendAsync(method, payload);
        }
        catch (Exception ex)
        {
            // Bildirim gönderilemese de iş akışı devam eder; istemci durumu REST ile de sorgulayabilir.
            logger.LogWarning(ex, "SignalR bildirimi gönderilemedi: {Method} → {UserId}", method, userId);
        }
    }
}

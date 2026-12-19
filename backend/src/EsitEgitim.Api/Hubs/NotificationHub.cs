using System.Text.Json;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Lessons;
using EsitEgitim.Core.Application.Live;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace EsitEgitim.Api.Hubs;

/// <summary>
/// Tek SignalR bağlantısı: /hubs/notifications?access_token=JWT
/// Sunucu → istemci olaylar: questionOffered, offerWithdrawn, questionUpdated, presenceChanged,
/// lessonStarted, lessonCancelled; oda içinde: roomMembers, captionReceived, whiteboardOp,
/// drawPermissionChanged, paceWarning, sessionEnded.
/// İstemci → sunucu metotlar (canlı oturum odası): JoinSession, LeaveSession, SendCaption,
/// DrawWhiteboard, SetDrawPermission.
/// </summary>
[Authorize]
public class NotificationHub(ILiveSessionService live, LiveRoomStore rooms) : Hub
{
    /// <summary>Canlı oturum odasına katılır; tahtanın ve son altyazıların anlık görüntüsünü döner.</summary>
    public async Task<RoomSnapshot> JoinSession(Guid sessionId)
    {
        var userId = UserId;
        RoomAccess access;
        try
        {
            access = await live.GetRoomAccessAsync(sessionId, userId, Context.ConnectionAborted);
        }
        catch (AppException ex)
        {
            throw new HubException(ex.Title);
        }

        var name = Context.User?.FindFirst(AppClaims.Name)?.Value ?? "";
        var snapshot = rooms.Join(access, Context.ConnectionId, userId, name);
        var group = LiveRoomStore.Group(sessionId);
        await Groups.AddToGroupAsync(Context.ConnectionId, group);
        await Clients.OthersInGroup(group).SendAsync("roomMembers", new { sessionId, members = snapshot.Members });
        return snapshot;
    }

    public async Task LeaveSession(Guid sessionId)
    {
        var group = LiveRoomStore.Group(sessionId);
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, group);
        if (rooms.Leave(sessionId, Context.ConnectionId) is { } members)
            await Clients.Group(group).SendAsync("roomMembers", new { sessionId, members });
    }

    /// <summary>
    /// Konuşmanın metne çevrilmiş hali (tarayıcıdaki konuşma tanıma üretir). isFinal=false ara sonuçtur.
    /// latencyMs: konuşma ile metnin oluşması arasındaki gecikme (biliniyorsa).
    /// Eğitmen çok hızlı konuşursa veya gecikme büyürse eğitmene "paceWarning" gider.
    /// </summary>
    public async Task SendCaption(Guid sessionId, string text, bool isFinal, int? latencyMs)
    {
        var (caption, warning) = rooms.AddCaption(sessionId, Context.ConnectionId, text, isFinal, latencyMs);
        await Clients.OthersInGroup(LiveRoomStore.Group(sessionId)).SendAsync("captionReceived", caption);
        if (warning is not null)
            await Clients.Caller.SendAsync("paceWarning", warning);
    }

    /// <summary>Tahta işlemi (çizgi, şekil, yazı, formül, silme, temizleme); odadaki diğerlerine iletilir.</summary>
    public async Task DrawWhiteboard(Guid sessionId, JsonElement op)
    {
        var stored = rooms.ApplyWhiteboardOp(sessionId, Context.ConnectionId, op);
        await Clients.OthersInGroup(LiveRoomStore.Group(sessionId))
            .SendAsync("whiteboardOp", new { sessionId, by = UserId, op = stored });
    }

    /// <summary>Eğitmen bir öğrenciye tahtaya yazma (kalem) yetkisi verir veya geri alır.</summary>
    public async Task SetDrawPermission(Guid sessionId, Guid studentId, bool canDraw)
    {
        var members = rooms.SetDrawPermission(sessionId, Context.ConnectionId, studentId, canDraw);
        var group = LiveRoomStore.Group(sessionId);
        await Clients.Group(group).SendAsync("drawPermissionChanged", new { sessionId, studentId, canDraw });
        await Clients.Group(group).SendAsync("roomMembers", new { sessionId, members });
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        foreach (var (sessionId, members) in rooms.LeaveAll(Context.ConnectionId))
            await Clients.Group(LiveRoomStore.Group(sessionId)).SendAsync("roomMembers", new { sessionId, members });
        await base.OnDisconnectedAsync(exception);
    }

    private Guid UserId => Guid.Parse(Context.UserIdentifier!);
}

/// <summary>SignalR kullanıcı kimliği = token'daki "sub" (kullanıcı Id).</summary>
public class SubClaimUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection) =>
        connection.User?.FindFirst(AppClaims.UserId)?.Value;
}

public class SignalRNotifier(
    IHubContext<NotificationHub> hub,
    LiveRoomStore rooms,
    ILogger<SignalRNotifier> logger) : INotifier
{
    public Task QuestionOfferedAsync(Guid volunteerId, IncomingOfferDto offer) =>
        SendAsync(volunteerId, "questionOffered", offer);

    public Task OfferWithdrawnAsync(Guid volunteerId, Guid offerId, string reason) =>
        SendAsync(volunteerId, "offerWithdrawn", new { offerId, reason });

    public Task QuestionUpdatedAsync(Guid userId, QuestionDto question) =>
        SendAsync(userId, "questionUpdated", question);

    public Task PresenceChangedAsync(Guid volunteerId, PresenceStatus presence) =>
        SendAsync(volunteerId, "presenceChanged", new { presence });

    public Task LessonStartedAsync(IReadOnlyCollection<Guid> studentIds, LessonEventDto lesson) =>
        SendToUsersAsync(studentIds, "lessonStarted", lesson);

    public Task LessonCancelledAsync(IReadOnlyCollection<Guid> studentIds, LessonEventDto lesson) =>
        SendToUsersAsync(studentIds, "lessonCancelled", lesson);

    public Task PrivateRequestUpdatedAsync(Guid userId, Core.Application.PrivateRequests.PrivateRequestDto request) =>
        SendAsync(userId, "privateRequestUpdated", request);

    public Task DonationUpdatedAsync(Guid studentId, Core.Application.Donations.NeedDto need) =>
        SendAsync(studentId, "donationUpdated", need);

    public async Task SessionEndedAsync(Guid sessionId)
    {
        try
        {
            await hub.Clients.Group(LiveRoomStore.Group(sessionId)).SendAsync("sessionEnded", new { sessionId });
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "SignalR bildirimi gönderilemedi: sessionEnded → {SessionId}", sessionId);
        }
        finally
        {
            rooms.Close(sessionId); // tahta ve altyazı geçmişi bellekten silinir
        }
    }

    private async Task SendToUsersAsync(IReadOnlyCollection<Guid> userIds, string method, object payload)
    {
        if (userIds.Count == 0) return;
        try
        {
            await hub.Clients.Users(userIds.Select(id => id.ToString()).ToList()).SendAsync(method, payload);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "SignalR bildirimi gönderilemedi: {Method} → {Count} kullanıcı", method, userIds.Count);
        }
    }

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

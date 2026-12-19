using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.PrivateRequests;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>
/// Birebir özel ders / mentorluk randevusu: öğrenci istek gönderir, taraflar sırayla kabul eder veya
/// karşı teklif verir. Kabulde randevu (oturum) oluşur; gönüllü saatinde başlatır.
/// Her değişiklikte karşı tarafa SignalR "privateRequestUpdated" gider.
/// </summary>
[ApiController]
[Route("api/private-requests")]
[Authorize(Roles = Roles.Student + "," + Roles.Volunteer)]
public class PrivateRequestsController(IPrivateRequestService requests) : ControllerBase
{
    /// <summary>Öğrenci: gönüllüye istek gönderir (en fazla 3 bekleyen; aynı gönüllüye tek açık istek).</summary>
    [Authorize(Roles = Roles.Student)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost]
    public Task<PrivateRequestDto> Create(CreatePrivateRequest request, CancellationToken ct) =>
        requests.CreateAsync(User.GetUserId(), request, ct);

    /// <summary>Öğrenci: gönderdikleri; gönüllü: aldıkları (son 30 gün). active=true: bekleyen + yaklaşan/canlı randevular.</summary>
    [HttpGet("mine")]
    public Task<IReadOnlyList<PrivateRequestDto>> Mine([FromQuery] bool active = false, CancellationToken ct = default) =>
        requests.GetMineAsync(User.GetUserId(), active, ct);

    [HttpGet("{id:guid}")]
    public Task<PrivateRequestDto> Get(Guid id, CancellationToken ct) => requests.GetAsync(id, User.GetUserId(), ct);

    /// <summary>Sıra sizdeyse son öneriyi kabul eder → randevu oluşur (saat çakışması kontrol edilir).</summary>
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("{id:guid}/accept")]
    public Task<PrivateRequestDto> Accept(Guid id, CancellationToken ct) => requests.AcceptAsync(id, User.GetUserId(), ct);

    /// <summary>Sıra sizdeyse yeni saat önerir (istek başına en fazla 6 öneri); sıra karşı tarafa geçer.</summary>
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("{id:guid}/counter")]
    public Task<PrivateRequestDto> Counter(Guid id, ProposeTimeRequest request, CancellationToken ct) =>
        requests.CounterAsync(id, User.GetUserId(), request, ct);

    /// <summary>Gönüllü: bekleyen isteği reddeder.</summary>
    [Authorize(Roles = Roles.Volunteer)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("{id:guid}/reject")]
    public Task<PrivateRequestDto> Reject(Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] PrivateRequestNoteRequest? request, CancellationToken ct) =>
        requests.RejectAsync(id, User.GetUserId(), request?.Note, ct);

    /// <summary>Öğrenci: bekleyen isteği geri çeker. İki taraf da: başlamamış randevuyu iptal eder.</summary>
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("{id:guid}/cancel")]
    public Task<PrivateRequestDto> Cancel(Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] PrivateRequestNoteRequest? request, CancellationToken ct) =>
        requests.CancelAsync(id, User.GetUserId(), request?.Note, ct);

    /// <summary>Gönüllü: randevuyu başlatır (en erken 15 dk önce). Öğrenciye "privateRequestUpdated" (session.meetingUrl dolu).</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [HttpPost("{id:guid}/start")]
    public Task<PrivateRequestDto> Start(Guid id, CancellationToken ct) => requests.StartAsync(id, User.GetUserId(), ct);

    /// <summary>Gönüllü: canlı randevuyu bitirir; oda kapanır ("sessionEnded"), iki taraf puanlayabilir.</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [HttpPost("{id:guid}/complete")]
    public Task<PrivateRequestDto> Complete(Guid id, CancellationToken ct) => requests.CompleteAsync(id, User.GetUserId(), ct);
}

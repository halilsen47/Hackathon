using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Donations;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>
/// Bağış eşleştirme: öğrenci ihtiyaç ilanı açar, bağışçı taahhüt verir, öğrenci teslimi onaylar.
/// Para ve adres platformdan geçmez.
/// </summary>
[ApiController]
[Route("api/donations")]
[Authorize]
public class DonationsController(IDonationService donations) : ControllerBase
{
    /// <summary>Açık ihtiyaç ilanları (bağışçı ve admin).</summary>
    [Authorize(Roles = Roles.Donor + "," + Roles.Admin)]
    [HttpGet("needs")]
    public Task<PagedResult<NeedDto>> Search([FromQuery] NeedQuery query, CancellationToken ct) =>
        donations.SearchAsync(query, User.GetUserId(), ct);

    /// <summary>Öğrenci: ihtiyaç ilanı açar (en fazla 3 açık ilan).</summary>
    [Authorize(Roles = Roles.Student)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("needs")]
    public Task<NeedDto> CreateNeed(CreateNeedRequest request, CancellationToken ct) =>
        donations.CreateNeedAsync(User.GetUserId(), request, ct);

    /// <summary>Öğrenci: kendi ilanları (tüm taahhütleriyle).</summary>
    [Authorize(Roles = Roles.Student)]
    [HttpGet("needs/mine")]
    public Task<IReadOnlyList<NeedDto>> MyNeeds(CancellationToken ct) =>
        donations.GetMyNeedsAsync(User.GetUserId(), ct);

    /// <summary>İlan ayrıntısı. Öğrenci yalnızca kendi ilanını görür.</summary>
    [Authorize(Roles = Roles.Donor + "," + Roles.Admin + "," + Roles.Student)]
    [HttpGet("needs/{id:guid}")]
    public async Task<NeedDto> Get(Guid id, CancellationToken ct)
    {
        var need = await donations.GetAsync(id, User.GetUserId(), User.IsInRole(Roles.Admin), ct);
        if (User.IsInRole(Roles.Student) && !need.IsMine) throw AppException.NotFound("İhtiyaç");
        return need;
    }

    /// <summary>Öğrenci (kendi ilanı) veya admin: ilanı kapatır.</summary>
    [Authorize(Roles = Roles.Student + "," + Roles.Admin)]
    [HttpPost("needs/{id:guid}/close")]
    public Task<NeedDto> Close(Guid id, CancellationToken ct) =>
        donations.CloseNeedAsync(id, User.GetUserId(), User.IsInRole(Roles.Admin), ct);

    /// <summary>Bağışçı: ihtiyaca taahhüt verir (kalan adet kadar). Öğrenciye "donationUpdated" gider.</summary>
    [Authorize(Roles = Roles.Donor)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("needs/{id:guid}/pledges")]
    public Task<PledgeDto> Pledge(Guid id, CreatePledgeRequest request, CancellationToken ct) =>
        donations.PledgeAsync(id, User.GetUserId(), request, ct);

    /// <summary>Bağışçı: taahhütlerim.</summary>
    [Authorize(Roles = Roles.Donor)]
    [HttpGet("pledges/mine")]
    public Task<IReadOnlyList<PledgeDto>> MyPledges(CancellationToken ct) =>
        donations.GetMyPledgesAsync(User.GetUserId(), ct);

    /// <summary>Bağışçı: teslim edilmemiş taahhüdü iptal eder.</summary>
    [Authorize(Roles = Roles.Donor)]
    [HttpPost("pledges/{id:guid}/cancel")]
    public Task<PledgeDto> CancelPledge(Guid id, CancellationToken ct) =>
        donations.CancelPledgeAsync(id, User.GetUserId(), ct);

    /// <summary>Öğrenci: bağışı teslim aldığını onaylar.</summary>
    [Authorize(Roles = Roles.Student)]
    [HttpPost("pledges/{id:guid}/delivered")]
    public Task<PledgeDto> Delivered(Guid id, CancellationToken ct) =>
        donations.ConfirmDeliveryAsync(id, User.GetUserId(), ct);
}

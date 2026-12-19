using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Complaints;
using EsitEgitim.Core.Domain;
using EsitEgitim.Core.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Şikâyet bildirimi (öğrenci, gönüllü, bağışçı).</summary>
[ApiController]
[Route("api/complaints")]
[Authorize(Roles = Roles.Student + "," + Roles.Volunteer + "," + Roles.Donor)]
public class ComplaintsController(IComplaintService complaints) : ControllerBase
{
    /// <summary>
    /// Kullanıcıyı şikâyet eder. SessionId verilirse iki taraf da o oturumda olmalı; verilmezse taraflar
    /// daha önce bir oturumda, özel ders isteğinde veya bağışta karşılaşmış olmalı. Günde en fazla 5.
    /// </summary>
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost]
    public Task<MyComplaintDto> Create(CreateComplaintRequest request, CancellationToken ct) =>
        complaints.CreateAsync(User.GetUserId(), request, ct);

    /// <summary>Gönderdiğim şikâyetler ve durumları.</summary>
    [HttpGet("mine")]
    public Task<IReadOnlyList<MyComplaintDto>> Mine(CancellationToken ct) =>
        complaints.GetMineAsync(User.GetUserId(), ct);

    /// <summary>Geçerli şikâyet nedenleri.</summary>
    [AllowAnonymous]
    [HttpGet("reasons")]
    public IReadOnlyList<string> Reasons() => ComplaintReasons.All;
}

/// <summary>Admin: şikâyetleri inceleme ve kullanıcı yaptırımları.</summary>
[ApiController]
[Route("api/admin")]
[Authorize(Roles = Roles.Admin)]
public class AdminComplaintsController(IComplaintService complaints) : ControllerBase
{
    /// <summary>Şikâyetler (önce açık/incelenenler, sonra yeniler). status verilmezse hepsi.</summary>
    [HttpGet("complaints")]
    public Task<PagedResult<AdminComplaintDto>> List([FromQuery] ComplaintStatus? status,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default) =>
        complaints.ListAsync(status, page, pageSize, ct);

    [HttpGet("complaints/{id:guid}")]
    public Task<AdminComplaintDto> Get(Guid id, CancellationToken ct) => complaints.GetAsync(id, ct);

    /// <summary>Open → UnderReview.</summary>
    [HttpPost("complaints/{id:guid}/review")]
    public Task<AdminComplaintDto> Review(Guid id, CancellationToken ct) =>
        complaints.StartReviewAsync(id, User.GetUserId(), ct);

    /// <summary>Şikâyeti haklı bulup kapatır; Action: None | SuspendVolunteer | BanUser.</summary>
    [HttpPost("complaints/{id:guid}/resolve")]
    public Task<AdminComplaintDto> Resolve(Guid id, ResolveComplaintRequest request, CancellationToken ct) =>
        complaints.ResolveAsync(id, User.GetUserId(), request, ct);

    /// <summary>Şikâyeti yersiz bulup kapatır.</summary>
    [HttpPost("complaints/{id:guid}/dismiss")]
    public Task<AdminComplaintDto> Dismiss(Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] ComplaintNoteRequest? request, CancellationToken ct) =>
        complaints.DismissAsync(id, User.GetUserId(), request?.Note, ct);

    /// <summary>Kullanıcının yasağını kaldırır.</summary>
    [HttpPost("users/{id:guid}/unban")]
    public Task<ComplaintUserDto> Unban(Guid id, CancellationToken ct) => complaints.UnbanAsync(id, ct);
}

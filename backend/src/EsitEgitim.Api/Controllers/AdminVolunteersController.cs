using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Admin;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain;
using EsitEgitim.Core.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace EsitEgitim.Api.Controllers;

/// <summary>Admin onay paneli: gönüllü başvurularını inceleme ve karar verme.</summary>
[ApiController]
[Route("api/admin/volunteers")]
[Authorize(Roles = Roles.Admin)]
public class AdminVolunteersController(IVolunteerReviewService reviews) : ControllerBase
{
    /// <summary>Başvuruları listeler. Varsayılan: onay bekleyenler (Pending).</summary>
    [HttpGet]
    public Task<PagedResult<VolunteerProfileDto>> List(
        [FromQuery] VolunteerApprovalStatus? status = VolunteerApprovalStatus.Pending,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default) =>
        reviews.ListAsync(status, page, pageSize, ct);

    [HttpGet("{id:guid}")]
    public Task<VolunteerProfileDto> Get(Guid id, CancellationToken ct) =>
        reviews.GetAsync(id, ct);

    /// <summary>Başvuruyu onaylar (askıdaki veya reddedilmiş gönüllüyü yeniden onaylamak için de kullanılır).</summary>
    [HttpPost("{id:guid}/approve")]
    public Task<VolunteerProfileDto> Approve(Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] ReviewVolunteerRequest? request, CancellationToken ct) =>
        reviews.ApproveAsync(id, User.GetUserId(), request?.Note, ct);

    /// <summary>Bekleyen başvuruyu reddeder.</summary>
    [HttpPost("{id:guid}/reject")]
    public Task<VolunteerProfileDto> Reject(Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] ReviewVolunteerRequest? request, CancellationToken ct) =>
        reviews.RejectAsync(id, User.GetUserId(), request?.Note, ct);

    /// <summary>Onaylı gönüllüyü askıya alır (ör. şikayet veya düşük puan sonrası).</summary>
    [HttpPost("{id:guid}/suspend")]
    public Task<VolunteerProfileDto> Suspend(Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] ReviewVolunteerRequest? request, CancellationToken ct) =>
        reviews.SuspendAsync(id, User.GetUserId(), request?.Note, ct);
}

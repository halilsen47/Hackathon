using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Application.Students;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

[ApiController]
[Route("api/students")]
[Authorize(Roles = Roles.Student)]
public class StudentsController(IStudentService students) : ControllerBase
{
    [HttpGet("me")]
    public Task<StudentProfileDto> GetMine(CancellationToken ct) =>
        students.GetMineAsync(User.GetUserId(), ct);

    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPut("me")]
    public Task<StudentProfileDto> UpdateMine(UpdateStudentProfileRequest request, CancellationToken ct) =>
        students.UpdateMineAsync(User.GetUserId(), request, ct);
}

[ApiController]
[Route("api/volunteers")]
[Authorize]
public class VolunteersController(IVolunteerService volunteers, IQuestionService questions) : ControllerBase
{
    /// <summary>
    /// Onaylı gönüllüleri arar. Müsait olanlar önce, sonra puana göre sıralanır.
    /// Örn: ?level=Ortaokul&amp;subject=Matematik veya ?mentorshipField=Bilgisayar
    /// </summary>
    [HttpGet]
    public Task<PagedResult<VolunteerPublicDto>> Search([FromQuery] VolunteerSearchQuery query, CancellationToken ct) =>
        volunteers.SearchAsync(query, ct);

    /// <summary>Gönüllünün herkese açık profili (yalnızca onaylı gönüllüler).</summary>
    [HttpGet("{id:guid}")]
    public Task<VolunteerPublicDto> Get(Guid id, CancellationToken ct) =>
        volunteers.GetPublicAsync(id, ct);

    /// <summary>Gönüllünün kendi profili; onay bekleyen gönüllüler de görebilir.</summary>
    [Authorize(Roles = Roles.Volunteer)]
    [HttpGet("me")]
    public Task<VolunteerProfileDto> GetMine(CancellationToken ct) =>
        volunteers.GetMineAsync(User.GetUserId(), ct);

    /// <summary>Profil, yetkinlikler ve müsaitlik dilimlerini günceller (listeler tamamen değiştirilir).</summary>
    [Authorize(Roles = Roles.Volunteer)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPut("me")]
    public Task<VolunteerProfileDto> UpdateMine(UpdateVolunteerProfileRequest request, CancellationToken ct) =>
        volunteers.UpdateMineAsync(User.GetUserId(), request, ct);

    /// <summary>
    /// Anlık soru kuyruğu için müsaitlik: "Available" veya "Offline".
    /// Aktif çağrı/oturum varken (Busy) değiştirilemez. Yalnızca onaylı gönüllüler.
    /// </summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPut("me/presence")]
    public async Task<SetPresenceRequest> SetPresence(SetPresenceRequest request, CancellationToken ct) =>
        new(await questions.SetPresenceAsync(User.GetUserId(), request.Presence, ct));

    /// <summary>Eğitmenin şu an yanıt bekleyen çağrısı (yoksa 204). Sayfa yenilenince kullanılır.</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [HttpGet("me/offer")]
    public async Task<ActionResult<IncomingOfferDto>> CurrentOffer(CancellationToken ct) =>
        await questions.GetCurrentOfferAsync(User.GetUserId(), ct) is { } o ? Ok(o) : NoContent();
}

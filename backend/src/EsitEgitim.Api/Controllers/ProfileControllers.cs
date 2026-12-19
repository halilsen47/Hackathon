using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Students;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace EsitEgitim.Api.Controllers;

[ApiController]
[Route("api/students")]
[Authorize(Roles = Roles.Student)]
public class StudentsController(IStudentService students) : ControllerBase
{
    [HttpGet("me")]
    public Task<StudentProfileDto> GetMine(CancellationToken ct) =>
        students.GetMineAsync(User.GetUserId(), ct);

    [HttpPut("me")]
    public Task<StudentProfileDto> UpdateMine(UpdateStudentProfileRequest request, CancellationToken ct) =>
        students.UpdateMineAsync(User.GetUserId(), request, ct);
}

[ApiController]
[Route("api/volunteers")]
[Authorize]
public class VolunteersController(IVolunteerService volunteers) : ControllerBase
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
    [HttpPut("me")]
    public Task<VolunteerProfileDto> UpdateMine(UpdateVolunteerProfileRequest request, CancellationToken ct) =>
        volunteers.UpdateMineAsync(User.GetUserId(), request, ct);
}

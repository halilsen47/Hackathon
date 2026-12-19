using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Lessons;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Toplu açık dersler: gönüllü ders açar, öğrenciler kontenjan dahilinde katılır.</summary>
[ApiController]
[Route("api/lessons")]
[Authorize]
public class LessonsController(ILessonService lessons) : ControllerBase
{
    /// <summary>Yaklaşan ve canlı açık dersler (başlangıç saatine göre).</summary>
    [HttpGet]
    public Task<PagedResult<LessonDto>> Search([FromQuery] LessonQuery query, CancellationToken ct) =>
        lessons.SearchAsync(query, User.GetUserId(), ct);

    /// <summary>Eğitmen: açtığı dersler. Öğrenci: kayıtlı olduğu dersler. Son 7 gün + yaklaşanlar.</summary>
    [Authorize(Roles = Roles.Student + "," + Roles.Volunteer)]
    [HttpGet("mine")]
    public Task<IReadOnlyList<LessonDto>> Mine(CancellationToken ct) =>
        lessons.GetMineAsync(User.GetUserId(), User.IsInRole(Roles.Volunteer), ct);

    [HttpGet("{id:guid}")]
    public Task<LessonDto> Get(Guid id, CancellationToken ct) =>
        lessons.GetAsync(id, User.GetUserId(), ct);

    /// <summary>Açık ders oluşturur. Eğitmenin konunun kademe/dersinde yetkinliği olmalı; en fazla 5 yaklaşan ders.</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost]
    public Task<LessonDto> Create(CreateLessonRequest request, CancellationToken ct) =>
        lessons.CreateAsync(User.GetUserId(), request, ct);

    /// <summary>Derse kayıt (kontenjan ve saat çakışması kontrol edilir). Altyazı isteyen öğrenci katılınca altyazı açılır.</summary>
    [Authorize(Roles = Roles.Student)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpPost("{id:guid}/enroll")]
    public Task<LessonDto> Enroll(Guid id, CancellationToken ct) =>
        lessons.EnrollAsync(id, User.GetUserId(), ct);

    /// <summary>Kaydı siler (ders başlamadan).</summary>
    [Authorize(Roles = Roles.Student)]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [HttpDelete("{id:guid}/enroll")]
    public Task<LessonDto> Leave(Guid id, CancellationToken ct) =>
        lessons.LeaveAsync(id, User.GetUserId(), ct);

    /// <summary>Dersi başlatır (planlanan saatten en fazla 15 dk önce). Kayıtlılara "lessonStarted" gider.</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [HttpPost("{id:guid}/start")]
    public Task<LessonDto> Start(Guid id, CancellationToken ct) =>
        lessons.StartAsync(id, User.GetUserId(), ct);

    /// <summary>Canlı dersi bitirir; oda kapanır, eğitmen tekrar müsait olur.</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [HttpPost("{id:guid}/complete")]
    public Task<LessonDto> Complete(Guid id, CancellationToken ct) =>
        lessons.CompleteAsync(id, User.GetUserId(), ct);

    /// <summary>Başlamamış dersi iptal eder. Kayıtlılara "lessonCancelled" gider.</summary>
    [Authorize(Policy = Policies.ApprovedVolunteer)]
    [HttpPost("{id:guid}/cancel")]
    public Task<LessonDto> Cancel(Guid id, CancellationToken ct) =>
        lessons.CancelAsync(id, User.GetUserId(), ct);
}

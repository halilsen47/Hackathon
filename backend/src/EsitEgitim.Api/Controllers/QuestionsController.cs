using EsitEgitim.Api.Auth;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EsitEgitim.Api.Controllers;

/// <summary>Anlık soru çözümü (çağrı/kuyruk sistemi).</summary>
[ApiController]
[Route("api/questions")]
[Authorize]
public class QuestionsController(IQuestionService questions) : ControllerBase
{
    /// <summary>
    /// Soru gönderir: yapay zeka konuyu analiz eder, en uygun müsait eğitmene
    /// çağrı düşer. Aynı anda tek açık soru; kullanıcı başına dakikada 3 istek.
    /// </summary>
    [Authorize(Roles = Roles.Student)]
    [EnableRateLimiting(RateLimitPolicies.Question)]
    [HttpPost]
    public Task<QuestionDto> Create(CreateQuestionRequest request, CancellationToken ct) =>
        questions.CreateAsync(User.GetUserId(), request, ct);

    /// <summary>Öğrencinin açık sorusu (yoksa 204).</summary>
    [Authorize(Roles = Roles.Student)]
    [HttpGet("current")]
    public async Task<ActionResult<QuestionDto>> Current(CancellationToken ct) =>
        await questions.GetCurrentForStudentAsync(User.GetUserId(), ct) is { } q ? Ok(q) : NoContent();

    /// <summary>Soru detayı (sahibi öğrenci, çağrı alan eğitmen veya admin).</summary>
    [HttpGet("{id:guid}")]
    public Task<QuestionDto> Get(Guid id, CancellationToken ct) =>
        questions.GetAsync(id, User.GetUserId(), User.IsInRole(Roles.Admin), ct);

    /// <summary>Henüz oturum başlamadıysa soruyu iptal eder; çağrıdaki eğitmen serbest kalır.</summary>
    [Authorize(Roles = Roles.Student)]
    [HttpPost("{id:guid}/cancel")]
    public Task<QuestionDto> Cancel(Guid id, CancellationToken ct) =>
        questions.CancelAsync(id, User.GetUserId(), ct);

    /// <summary>Oturumu bitirir (öğrenci veya eğitmen). Eğitmen tekrar müsait olur.</summary>
    [HttpPost("{id:guid}/complete")]
    public Task<QuestionDto> Complete(Guid id, CancellationToken ct) =>
        questions.CompleteAsync(id, User.GetUserId(), ct);
}

/// <summary>Eğitmene düşen çağrıya yanıt (yalnızca onaylı gönüllüler).</summary>
[ApiController]
[Route("api/offers")]
[Authorize(Policy = Policies.ApprovedVolunteer)]
public class OffersController(IQuestionService questions) : ControllerBase
{
    /// <summary>Çağrıyı kabul eder; oturum (video odası) açılır ve öğrenciye bildirilir.</summary>
    [HttpPost("{id:guid}/accept")]
    public Task<QuestionDto> Accept(Guid id, CancellationToken ct) =>
        questions.AcceptOfferAsync(id, User.GetUserId(), ct);

    /// <summary>Çağrıyı reddeder; soru sıradaki en yüksek skorlu eğitmene aktarılır.</summary>
    [HttpPost("{id:guid}/reject")]
    public async Task<IActionResult> Reject(Guid id, CancellationToken ct)
    {
        await questions.RejectOfferAsync(id, User.GetUserId(), ct);
        return NoContent();
    }
}

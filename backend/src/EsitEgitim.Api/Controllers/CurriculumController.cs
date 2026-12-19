using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Api.Controllers;

/// <summary>MEB müfredat konuları (herkese açık, salt okunur).</summary>
[ApiController]
[Route("api/curriculum")]
public class CurriculumController(AppDbContext db) : ControllerBase
{
    public record TopicDto(string Code, EducationLevel Level, int Grade, string Subject, string Unit, string Topic);

    /// <summary>Konuları kademe, sınıf ve derse göre filtreleyerek listeler.</summary>
    [HttpGet]
    public async Task<IEnumerable<TopicDto>> Get(
        [FromQuery] EducationLevel? level, [FromQuery] int? grade, [FromQuery] string? subject, CancellationToken ct)
    {
        var q = db.CurriculumTopics.AsNoTracking();
        if (level is not null) q = q.Where(t => t.Level == level);
        if (grade is not null) q = q.Where(t => t.Grade == grade);
        if (!string.IsNullOrWhiteSpace(subject)) q = q.Where(t => t.Subject == subject);

        return await q.OrderBy(t => t.Grade).ThenBy(t => t.Subject).ThenBy(t => t.Code)
            .Select(t => new TopicDto(t.Code, t.Level, t.Grade, t.Subject, t.Unit, t.Topic))
            .ToListAsync(ct);
    }

    /// <summary>Kademe bazında ders adları (form seçimleri için).</summary>
    [HttpGet("subjects")]
    public async Task<IEnumerable<string>> Subjects([FromQuery] EducationLevel? level, CancellationToken ct)
    {
        var q = db.CurriculumTopics.AsNoTracking();
        if (level is not null) q = q.Where(t => t.Level == level);
        return await q.Select(t => t.Subject).Distinct().OrderBy(s => s).ToListAsync(ct);
    }
}

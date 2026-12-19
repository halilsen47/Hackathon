using System.Globalization;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Services;

/// <summary>Profil verilerinin iş kuralı doğrulamaları ve entity'ye dönüştürülmesi.</summary>
public class ProfileRules(AppDbContext db)
{
    public const int MaxExpertises = 30;
    public const int MaxSlots = 21;
    private static readonly string[] TimeFormats = ["HH:mm", "H:mm", "HH:mm:ss"];

    /// <summary>Kademe ile sınıfın uyumlu olup olmadığını kontrol eder.</summary>
    public static void ValidateGrade(EducationLevel level, int grade, ValidationErrors errors)
    {
        var (min, max) = level switch
        {
            EducationLevel.Ilkokul => (1, 4),
            EducationLevel.Ortaokul => (5, 8),
            EducationLevel.Lise => (9, 12),
            _ => (0, -1)
        };
        if (grade < min || grade > max)
            errors.Add("Grade", $"{level} için sınıf {min}-{max} arasında olmalı.");
    }

    /// <summary>
    /// Yetkinlikleri doğrular: ders adı müfredatta o kademede bulunmalı,
    /// konu kodu verilmişse kademe ve dersle eşleşmeli. Ders adı müfredattaki
    /// yazımla normalize edilir.
    /// </summary>
    public async Task<List<VolunteerExpertise>> BuildExpertisesAsync(
        IReadOnlyList<ExpertiseInput> inputs, ValidationErrors errors, CancellationToken ct)
    {
        var result = new List<VolunteerExpertise>();
        if (inputs.Count > MaxExpertises)
        {
            errors.Add("Expertises", $"En fazla {MaxExpertises} yetkinlik girilebilir.");
            return result;
        }

        // Müfredattaki (kademe, ders) çiftleri ve konu kodları tek sorguda alınır.
        var subjects = await db.CurriculumTopics.AsNoTracking()
            .Select(t => new { t.Level, t.Subject }).Distinct().ToListAsync(ct);
        var codes = inputs.Where(i => !string.IsNullOrWhiteSpace(i.TopicCode))
            .Select(i => i.TopicCode!.Trim()).Distinct().ToList();
        var topics = await db.CurriculumTopics.AsNoTracking()
            .Where(t => codes.Contains(t.Code)).ToDictionaryAsync(t => t.Code, ct);

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < inputs.Count; i++)
        {
            var input = inputs[i];
            var field = $"Expertises[{i}]";

            if (input.Kind == ExpertiseKind.Mentorship)
            {
                var areaName = input.MentorshipField?.Trim();
                if (string.IsNullOrEmpty(areaName))
                {
                    errors.Add(field, "Mentorluk alanı (MentorshipField) zorunlu.");
                    continue;
                }
                if (seen.Add($"M|{areaName}"))
                    result.Add(new VolunteerExpertise { Kind = ExpertiseKind.Mentorship, MentorshipField = areaName });
                continue;
            }

            if (input.Level is null || string.IsNullOrWhiteSpace(input.Subject))
            {
                errors.Add(field, "Ders yetkinliği için kademe (Level) ve ders (Subject) zorunlu.");
                continue;
            }

            var subject = subjects.FirstOrDefault(s => s.Level == input.Level
                && string.Equals(s.Subject, input.Subject.Trim(), StringComparison.CurrentCultureIgnoreCase));
            if (subject is null)
            {
                errors.Add(field, $"'{input.Subject}' dersi {input.Level} kademesinin müfredatında yok.");
                continue;
            }

            string? topicCode = null;
            if (!string.IsNullOrWhiteSpace(input.TopicCode))
            {
                if (!topics.TryGetValue(input.TopicCode.Trim(), out var topic)
                    || topic.Level != subject.Level || topic.Subject != subject.Subject)
                {
                    errors.Add(field, $"'{input.TopicCode}' konu kodu bu kademe ve dersle eşleşmiyor.");
                    continue;
                }
                topicCode = topic.Code;
            }

            if (seen.Add($"C|{subject.Level}|{subject.Subject}|{topicCode}"))
                result.Add(new VolunteerExpertise
                {
                    Kind = ExpertiseKind.Curriculum,
                    Level = subject.Level,
                    Subject = subject.Subject,
                    TopicCode = topicCode
                });
        }
        return result;
    }

    /// <summary>Saat dilimlerini ayrıştırır; aynı gün içindeki çakışmaları reddeder.</summary>
    public static List<AvailabilitySlot> BuildSlots(IReadOnlyList<AvailabilityInput> inputs, ValidationErrors errors)
    {
        var result = new List<AvailabilitySlot>();
        if (inputs.Count > MaxSlots)
        {
            errors.Add("Availability", $"En fazla {MaxSlots} müsaitlik dilimi girilebilir.");
            return result;
        }

        for (var i = 0; i < inputs.Count; i++)
        {
            var input = inputs[i];
            var field = $"Availability[{i}]";
            if (!Enum.IsDefined(input.DayOfWeek))
            {
                errors.Add(field, "Geçersiz gün.");
                continue;
            }
            if (!TryParseTime(input.StartTime, out var start) || !TryParseTime(input.EndTime, out var end))
            {
                errors.Add(field, "Saatler \"HH:mm\" biçiminde olmalı (örn. 19:00).");
                continue;
            }
            if (start >= end)
            {
                errors.Add(field, "Başlangıç saati bitiş saatinden önce olmalı.");
                continue;
            }
            var overlap = result.Any(s => s.DayOfWeek == input.DayOfWeek && start < s.EndTime && s.StartTime < end);
            if (overlap)
            {
                errors.Add(field, "Aynı gün içindeki müsaitlik dilimleri çakışıyor.");
                continue;
            }
            result.Add(new AvailabilitySlot { DayOfWeek = input.DayOfWeek, StartTime = start, EndTime = end });
        }
        return result;
    }

    private static bool TryParseTime(string? value, out TimeOnly time) =>
        TimeOnly.TryParseExact(value?.Trim(), TimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out time);
}

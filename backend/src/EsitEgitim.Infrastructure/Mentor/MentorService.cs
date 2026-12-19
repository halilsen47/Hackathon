using EsitEgitim.Core.Application.Ai;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Mentor;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Mentor;

/// <summary>
/// Yapay zeka destekli kariyer mentorluğu sohbeti. Öğrencinin kademe/ilgi alanlarını ve onaylı
/// mentor listesini yapay zekaya verir; önerilen mentorları listeyle doğrulayıp profil bilgisiyle döner.
/// Yapay zekaya gönüllüden yalnızca adı, bölümü, mesleği ve mentorluk alanları gider (e-posta, soyad gitmez).
/// </summary>
public class MentorService(AppDbContext db, IAiClient ai) : IMentorService
{
    public const int MaxMentors = 50;

    public async Task<MentorChatReplyDto> ChatAsync(Guid studentId, MentorChatRequest request, CancellationToken ct)
    {
        if (request.Messages[^1].Role != "user")
            throw new AppException(400, "Son mesaj öğrencinin mesajı olmalı.");

        var student = await db.StudentProfiles.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == studentId, ct)
                      ?? throw AppException.NotFound("Öğrenci profili");

        var mentors = await db.VolunteerProfiles.AsNoTracking()
            .Where(v => v.ApprovalStatus == VolunteerApprovalStatus.Approved && !v.User.IsBanned
                        && v.Expertises.Any(e => e.Kind == ExpertiseKind.Mentorship))
            .OrderByDescending(v => v.Presence == PresenceStatus.Available)
            .ThenByDescending(v => v.RatingAverage)
            .Take(MaxMentors)
            .Select(v => new
            {
                v.UserId, v.User.FullName, v.Department, v.University, v.Occupation,
                v.RatingAverage, v.RatingCount, v.Presence,
                Fields = v.Expertises.Where(e => e.Kind == ExpertiseKind.Mentorship && e.MentorshipField != null)
                    .Select(e => e.MentorshipField!).ToList()
            })
            .ToListAsync(ct);

        var result = await ai.MentorChatAsync(new AiMentorChatRequest(
            new AiMentorStudent(student.Level, student.Grade, student.Interests),
            request.Messages.Select(m => new AiChatMessage(m.Role, m.Content.Trim())).ToList(),
            mentors.Select(m => new AiMentorInfo(
                m.UserId, FirstName(m.FullName), m.Department, m.University, m.Occupation, m.Fields,
                m.RatingAverage, m.RatingCount, m.Presence == PresenceStatus.Available)).ToList()), ct);

        // Yapay zekanın önerdiği kişi gerçekten gönderdiğimiz listede olmalı
        var byId = mentors.ToDictionary(m => m.UserId);
        var suggestions = result.SuggestedMentors
            .Where(s => byId.ContainsKey(s.VolunteerId))
            .DistinctBy(s => s.VolunteerId)
            .OrderByDescending(s => s.Score)
            .Take(3)
            .Select(s =>
            {
                var m = byId[s.VolunteerId];
                return new MentorSuggestionDto(m.UserId, m.FullName, m.Department, m.University,
                    s.Field, m.RatingAverage, m.RatingCount, m.Presence);
            })
            .ToList();

        var reply = string.IsNullOrWhiteSpace(result.Reply) ? "Şu an cevap veremiyorum, biraz sonra tekrar dener misin?" : result.Reply.Trim();
        return new MentorChatReplyDto(reply, result.SuggestedFields.Take(3).ToList(), suggestions, result.Source);
    }

    private static string FirstName(string fullName) =>
        fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";
}

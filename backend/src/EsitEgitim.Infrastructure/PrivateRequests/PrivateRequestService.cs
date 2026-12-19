using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Application.PrivateRequests;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using EsitEgitim.Infrastructure.Questions;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.PrivateRequests;

/// <summary>
/// Birebir özel ders / mentorluk randevusu. Öğrenci bir gönüllüye tarih-saat önerisiyle istek gönderir;
/// taraflar sırayla kabul eder, karşı teklif verir veya reddeder. Kabulde bir "Private" oturum (randevu)
/// oluşur; gönüllü saatinde başlatır, oda (görüntü + tahta + altyazı) anlık sorudaki gibi çalışır.
/// </summary>
public class PrivateRequestService(AppDbContext db, INotifier notifier, QuestionLocks locks) : IPrivateRequestService
{
    public const int MaxPendingPerStudent = 3;
    public const int MaxPendingPerVolunteer = 20;
    public const int MaxProposals = 6;
    public static readonly TimeSpan MinLeadTime = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan MaxLeadTime = TimeSpan.FromDays(30);
    public static readonly TimeSpan EarlyStart = TimeSpan.FromMinutes(15);
    /// <summary>Müsaitlik saatleri Türkiye saatiyle girilir (UTC+3, yaz saati yok).</summary>
    private static readonly TimeSpan TurkeyOffset = TimeSpan.FromHours(3);

    private static readonly PrivateRequestStatus[] Pending = [PrivateRequestStatus.AwaitingVolunteer, PrivateRequestStatus.AwaitingStudent];

    public async Task<PrivateRequestDto> CreateAsync(Guid studentId, CreatePrivateRequest request, CancellationToken ct)
    {
        var (startsAt, endsAt) = ValidateTime(request.StartsAt, request.DurationMinutes);

        var volunteer = await db.VolunteerProfiles.AsNoTracking().Include(v => v.Expertises)
            .FirstOrDefaultAsync(v => v.UserId == request.VolunteerId
                && v.ApprovalStatus == VolunteerApprovalStatus.Approved && !v.User.IsBanned, ct)
            ?? throw AppException.NotFound("Gönüllü");

        var errors = new ValidationErrors();
        string? topicCode = null;
        if (request.Kind == ExpertiseKind.Curriculum)
        {
            var topic = string.IsNullOrWhiteSpace(request.TopicCode) ? null
                : await db.CurriculumTopics.AsNoTracking().FirstOrDefaultAsync(t => t.Code == request.TopicCode, ct);
            if (topic is null)
                errors.Add(nameof(request.TopicCode), "Ders anlatımı için geçerli bir konu kodu gerekli.");
            else if (!volunteer.Expertises.Any(e => e.Kind == ExpertiseKind.Curriculum && e.Level == topic.Level && e.Subject == topic.Subject))
                errors.Add(nameof(request.TopicCode), $"Bu gönüllü {topic.Level} {topic.Subject} dersi vermiyor.");
            topicCode = topic?.Code;
        }
        else if (request.Kind == ExpertiseKind.Mentorship)
        {
            if (!volunteer.Expertises.Any(e => e.Kind == ExpertiseKind.Mentorship))
                errors.Add(nameof(request.Kind), "Bu gönüllü mentorluk vermiyor.");
        }
        else errors.Add(nameof(request.Kind), "Geçersiz tür.");
        errors.ThrowIfAny();

        if (await db.PrivateRequests.CountAsync(r => r.StudentId == studentId && Pending.Contains(r.Status), ct) >= MaxPendingPerStudent)
            throw AppException.Conflict($"Aynı anda en fazla {MaxPendingPerStudent} bekleyen isteğiniz olabilir.");
        var nowCheck = DateTime.UtcNow;
        if (await db.PrivateRequests.AnyAsync(r => r.StudentId == studentId && r.VolunteerId == request.VolunteerId
                && (Pending.Contains(r.Status) || (r.Status == PrivateRequestStatus.Accepted
                    && (r.Session!.Status == SessionStatus.Live
                        || (r.Session.Status == SessionStatus.Scheduled && r.Session.EndsAt > nowCheck)))), ct))
            throw AppException.Conflict("Bu gönüllüyle zaten açık bir isteğiniz veya randevunuz var.");
        if (await db.PrivateRequests.CountAsync(r => r.VolunteerId == request.VolunteerId && Pending.Contains(r.Status), ct) >= MaxPendingPerVolunteer)
            throw AppException.Conflict("Bu gönüllünün yanıt bekleyen çok fazla isteği var; daha sonra deneyin.");

        var now = DateTime.UtcNow;
        var pr = new PrivateRequest
        {
            StudentId = studentId,
            VolunteerId = request.VolunteerId,
            Kind = request.Kind,
            TopicCode = topicCode,
            Message = request.Message.Trim(),
            Status = PrivateRequestStatus.AwaitingVolunteer,
            CreatedAt = now,
            UpdatedAt = now
        };
        pr.Proposals.Add(NewProposal(ProposalParty.Student, startsAt, endsAt, request.Note));
        db.PrivateRequests.Add(pr);
        await db.SaveChangesAsync(ct);

        await NotifyAsync(pr.Id, pr.VolunteerId, ct);
        return await LoadAsync(pr.Id, studentId, ct);
    }

    public async Task<IReadOnlyList<PrivateRequestDto>> GetMineAsync(Guid userId, bool activeOnly, CancellationToken ct)
    {
        await ExpireStaleAsync(userId, ct);
        var since = DateTime.UtcNow.AddDays(-30);
        var q = db.PrivateRequests.AsNoTracking().Where(r => (r.StudentId == userId || r.VolunteerId == userId) && r.UpdatedAt >= since);
        if (activeOnly)
        {
            var now = DateTime.UtcNow;
            q = q.Where(r => Pending.Contains(r.Status) || (r.Status == PrivateRequestStatus.Accepted
                && (r.Session!.Status == SessionStatus.Live
                    || (r.Session.Status == SessionStatus.Scheduled && r.Session.EndsAt > now))));
        }
        var ids = await q.OrderByDescending(r => r.UpdatedAt).Take(50).Select(r => r.Id).ToListAsync(ct);
        var list = new List<PrivateRequestDto>();
        foreach (var id in ids) list.Add(await LoadAsync(id, userId, ct));
        return list;
    }

    public async Task<PrivateRequestDto> GetAsync(Guid id, Guid userId, CancellationToken ct)
    {
        await ExpireStaleAsync(userId, ct);
        return await LoadAsync(id, userId, ct);
    }

    public async Task<PrivateRequestDto> AcceptAsync(Guid id, Guid userId, CancellationToken ct)
    {
        Guid other;
        using (await locks.AcquireAsync(id, ct))
        {
            db.ChangeTracker.Clear();
            var pr = await FindForTurnAsync(id, userId, ct);
            var current = pr.Proposals.OrderBy(p => p.CreatedAt).Last();
            if (current.StartsAt <= DateTime.UtcNow)
                throw AppException.Conflict("Önerilen saat geçmiş; yeni bir saat önerin.");

            // Saat çakışmaları: gönüllünün başka oturumu, öğrencinin başka oturumu
            if (await db.Sessions.AnyAsync(s => s.VolunteerId == pr.VolunteerId
                    && (s.Status == SessionStatus.Scheduled || s.Status == SessionStatus.Live)
                    && s.StartsAt < current.EndsAt && current.StartsAt < s.EndsAt, ct))
                throw AppException.Conflict(pr.VolunteerId == userId
                    ? "Bu saatlerde başka bir dersiniz var; karşı teklif verin."
                    : "Gönüllünün bu saatlerde başka bir dersi var; karşı teklif verin.");
            if (await db.Sessions.AnyAsync(s => (s.Status == SessionStatus.Scheduled || s.Status == SessionStatus.Live)
                    && s.Participants.Any(p => p.StudentId == pr.StudentId)
                    && s.StartsAt < current.EndsAt && current.StartsAt < s.EndsAt, ct))
                throw AppException.Conflict(pr.StudentId == userId
                    ? "Bu saatlerde kayıtlı olduğunuz başka bir ders var; karşı teklif verin."
                    : "Öğrencinin bu saatlerde başka bir dersi var; karşı teklif verin.");

            var topicName = pr.TopicCode is null ? null
                : await db.CurriculumTopics.Where(t => t.Code == pr.TopicCode).Select(t => t.Topic).FirstOrDefaultAsync(ct);
            var session = new Session
            {
                Type = SessionType.Private,
                Status = SessionStatus.Scheduled,
                VolunteerId = pr.VolunteerId,
                Title = pr.Kind == ExpertiseKind.Mentorship ? "Mentorluk görüşmesi" : $"Özel ders: {topicName}",
                Description = pr.Message,
                TopicCode = pr.TopicCode,
                StartsAt = current.StartsAt,
                EndsAt = current.EndsAt,
                Capacity = 1,
                CaptionsEnabled = await db.StudentProfiles.AnyAsync(s => s.UserId == pr.StudentId && s.NeedsCaptions, ct)
            };
            session.MeetingUrl = $"https://meet.jit.si/EsitEgitim-{session.Id:N}";
            session.Participants.Add(new SessionParticipant { SessionId = session.Id, StudentId = pr.StudentId });
            db.Sessions.Add(session);

            pr.SessionId = session.Id;
            pr.Status = PrivateRequestStatus.Accepted;
            pr.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            other = Other(pr, userId);
        }
        await NotifyAsync(id, other, ct);
        return await LoadAsync(id, userId, ct);
    }

    public async Task<PrivateRequestDto> CounterAsync(Guid id, Guid userId, ProposeTimeRequest request, CancellationToken ct)
    {
        var (startsAt, endsAt) = ValidateTime(request.StartsAt, request.DurationMinutes);
        Guid other;
        using (await locks.AcquireAsync(id, ct))
        {
            db.ChangeTracker.Clear();
            var pr = await FindForTurnAsync(id, userId, ct);
            if (pr.Proposals.Count >= MaxProposals)
                throw AppException.Conflict($"Bir istekte en fazla {MaxProposals} öneri yapılabilir; kabul edin ya da isteği kapatın.");

            var isVolunteer = pr.VolunteerId == userId;
            var proposal = NewProposal(isVolunteer ? ProposalParty.Volunteer : ProposalParty.Student, startsAt, endsAt, request.Note);
            proposal.PrivateRequestId = pr.Id;
            db.PrivateRequestProposals.Add(proposal);
            pr.Status = isVolunteer ? PrivateRequestStatus.AwaitingStudent : PrivateRequestStatus.AwaitingVolunteer;
            pr.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            other = Other(pr, userId);
        }
        await NotifyAsync(id, other, ct);
        return await LoadAsync(id, userId, ct);
    }

    public async Task<PrivateRequestDto> RejectAsync(Guid id, Guid volunteerId, string? note, CancellationToken ct)
    {
        Guid student;
        using (await locks.AcquireAsync(id, ct))
        {
            db.ChangeTracker.Clear();
            var pr = await FindAsync(id, volunteerId, ct);
            if (pr.VolunteerId != volunteerId)
                throw AppException.Forbidden("İsteği yalnızca gönüllü reddedebilir; öğrenci iptal eder.");
            if (!Pending.Contains(pr.Status))
                throw AppException.Conflict($"İstek '{pr.Status}' durumunda; reddedilemez.");
            pr.Status = PrivateRequestStatus.Rejected;
            pr.UpdatedAt = DateTime.UtcNow;
            AddClosingNote(pr, ProposalParty.Volunteer, note);
            await db.SaveChangesAsync(ct);
            student = pr.StudentId;
        }
        await NotifyAsync(id, student, ct);
        return await LoadAsync(id, volunteerId, ct);
    }

    public async Task<PrivateRequestDto> CancelAsync(Guid id, Guid userId, string? note, CancellationToken ct)
    {
        Guid other;
        using (await locks.AcquireAsync(id, ct))
        {
            db.ChangeTracker.Clear();
            var pr = await FindAsync(id, userId, ct);
            var isVolunteer = pr.VolunteerId == userId;
            if (Pending.Contains(pr.Status))
            {
                if (isVolunteer)
                    throw AppException.Conflict("Bekleyen isteği gönüllü iptal etmez, reddeder (/reject).");
            }
            else if (pr.Status == PrivateRequestStatus.Accepted)
            {
                var session = await db.Sessions.FirstAsync(s => s.Id == pr.SessionId, ct);
                if (session.Status != SessionStatus.Scheduled)
                    throw AppException.Conflict("Başlamış veya bitmiş randevu iptal edilemez.");
                session.Status = SessionStatus.Cancelled;
            }
            else throw AppException.Conflict($"İstek '{pr.Status}' durumunda; iptal edilemez.");

            pr.Status = PrivateRequestStatus.Cancelled;
            pr.UpdatedAt = DateTime.UtcNow;
            AddClosingNote(pr, isVolunteer ? ProposalParty.Volunteer : ProposalParty.Student, note);
            await db.SaveChangesAsync(ct);
            other = Other(pr, userId);
        }
        await NotifyAsync(id, other, ct);
        return await LoadAsync(id, userId, ct);
    }

    public async Task<PrivateRequestDto> StartAsync(Guid id, Guid volunteerId, CancellationToken ct)
    {
        Guid student;
        using (await locks.AcquireAsync(id, ct))
        {
            db.ChangeTracker.Clear();
            var (pr, session) = await FindOwnSessionAsync(id, volunteerId, ct);
            var now = DateTime.UtcNow;
            if (session.Status != SessionStatus.Scheduled)
                throw AppException.Conflict($"Randevu '{session.Status}' durumunda; başlatılamaz.");
            if (now < session.StartsAt - EarlyStart)
                throw AppException.Conflict($"Randevu en erken planlanan saatten {EarlyStart.TotalMinutes:0} dk önce başlatılabilir.");
            if (now >= session.EndsAt)
                throw AppException.Conflict("Randevunun süresi geçmiş.");

            var volunteer = await db.VolunteerProfiles.FirstAsync(v => v.UserId == volunteerId, ct);
            if (volunteer.Presence == PresenceStatus.Busy)
                throw AppException.Conflict("Aktif bir çağrınız veya oturumunuz varken randevu başlatılamaz.");
            volunteer.Presence = PresenceStatus.Busy;
            session.Status = SessionStatus.Live;
            if (now < session.StartsAt) session.StartsAt = now;
            pr.UpdatedAt = now;
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw AppException.Conflict("Bu sırada size bir çağrı düştü; çağrıyı yanıtlayıp tekrar deneyin.");
            }
            student = pr.StudentId;
        }
        await notifier.PresenceChangedAsync(volunteerId, PresenceStatus.Busy);
        await NotifyAsync(id, student, ct);
        return await LoadAsync(id, volunteerId, ct);
    }

    public async Task<PrivateRequestDto> CompleteAsync(Guid id, Guid volunteerId, CancellationToken ct)
    {
        Guid student, sessionId;
        using (await locks.AcquireAsync(id, ct))
        {
            db.ChangeTracker.Clear();
            var (pr, session) = await FindOwnSessionAsync(id, volunteerId, ct);
            if (session.Status != SessionStatus.Live)
                throw AppException.Conflict($"Randevu '{session.Status}' durumunda; bitirilecek canlı oturum yok.");
            var now = DateTime.UtcNow;
            session.Status = SessionStatus.Completed;
            session.EndsAt = now > session.StartsAt ? now : session.StartsAt.AddSeconds(1);
            pr.UpdatedAt = now;
            var volunteer = await db.VolunteerProfiles.FirstAsync(v => v.UserId == volunteerId, ct);
            if (volunteer.Presence == PresenceStatus.Busy) volunteer.Presence = PresenceStatus.Available;
            await db.SaveChangesAsync(ct);
            student = pr.StudentId;
            sessionId = session.Id;
        }
        await notifier.SessionEndedAsync(sessionId);
        await notifier.PresenceChangedAsync(volunteerId, PresenceStatus.Available);
        await NotifyAsync(id, student, ct);
        return await LoadAsync(id, volunteerId, ct);
    }

    // ---------------------------------------------------------------- Yardımcılar

    private static (DateTime StartsAt, DateTime EndsAt) ValidateTime(DateTime startsAt, int durationMinutes)
    {
        var start = startsAt.Kind switch
        {
            DateTimeKind.Utc => startsAt,
            DateTimeKind.Local => startsAt.ToUniversalTime(),
            _ => DateTime.SpecifyKind(startsAt, DateTimeKind.Utc)
        };
        var now = DateTime.UtcNow;
        var errors = new ValidationErrors();
        if (start < now + MinLeadTime)
            errors.Add("StartsAt", $"Önerilen saat en az {MinLeadTime.TotalMinutes:0} dk sonrası olmalı.");
        else if (start > now + MaxLeadTime)
            errors.Add("StartsAt", $"En fazla {MaxLeadTime.TotalDays:0} gün sonrası için randevu istenebilir.");
        if (durationMinutes is < 15 or > 120)
            errors.Add("DurationMinutes", "Süre 15-120 dk olmalı.");
        errors.ThrowIfAny();
        return (start, start.AddMinutes(durationMinutes));
    }

    private static PrivateRequestProposal NewProposal(ProposalParty party, DateTime startsAt, DateTime endsAt, string? note) => new()
    {
        ProposedBy = party,
        StartsAt = startsAt,
        EndsAt = endsAt,
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
        CreatedAt = DateTime.UtcNow
    };

    /// <summary>Ret/iptal notu son önerinin notuna eklenir (ayrı tablo yok).</summary>
    private static void AddClosingNote(PrivateRequest pr, ProposalParty party, string? note)
    {
        if (string.IsNullOrWhiteSpace(note)) return;
        var last = pr.Proposals.OrderBy(p => p.CreatedAt).Last();
        var who = party == ProposalParty.Volunteer ? "Gönüllü" : "Öğrenci";
        var text = $"{last.Note} [{who}: {note.Trim()}]".Trim();
        last.Note = text.Length > 500 ? text[..500] : text;
    }

    private static Guid Other(PrivateRequest pr, Guid userId) => pr.StudentId == userId ? pr.VolunteerId : pr.StudentId;

    /// <summary>Bekleyen isteklerde son önerinin saati geçtiyse istek "Expired" olur.</summary>
    private async Task ExpireStaleAsync(Guid userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await db.PrivateRequests
            .Where(r => (r.StudentId == userId || r.VolunteerId == userId) && Pending.Contains(r.Status)
                        && r.Proposals.OrderByDescending(p => p.CreatedAt).Select(p => p.StartsAt).First() <= now)
            .ExecuteUpdateAsync(u => u.SetProperty(r => r.Status, PrivateRequestStatus.Expired).SetProperty(r => r.UpdatedAt, now), ct);
    }

    private async Task<PrivateRequest> FindAsync(Guid id, Guid userId, CancellationToken ct)
    {
        await ExpireStaleAsync(userId, ct);
        return await db.PrivateRequests.Include(r => r.Proposals)
                   .FirstOrDefaultAsync(r => r.Id == id && (r.StudentId == userId || r.VolunteerId == userId), ct)
               ?? throw AppException.NotFound("İstek");
    }

    private async Task<PrivateRequest> FindForTurnAsync(Guid id, Guid userId, CancellationToken ct)
    {
        var pr = await FindAsync(id, userId, ct);
        if (!Pending.Contains(pr.Status))
            throw AppException.Conflict($"İstek '{pr.Status}' durumunda; yanıt verilemez.");
        var myTurn = pr.Status == PrivateRequestStatus.AwaitingVolunteer ? pr.VolunteerId == userId : pr.StudentId == userId;
        if (!myTurn)
            throw AppException.Conflict("Sıra karşı tarafta; yanıtını bekleyin.");
        if (pr.VolunteerId == userId && !await db.VolunteerProfiles.AnyAsync(v => v.UserId == userId
                && v.ApprovalStatus == VolunteerApprovalStatus.Approved, ct))
            throw AppException.Forbidden("Onaylı gönüllü değilsiniz.");
        return pr;
    }

    private async Task<(PrivateRequest, Session)> FindOwnSessionAsync(Guid id, Guid volunteerId, CancellationToken ct)
    {
        var pr = await db.PrivateRequests.FirstOrDefaultAsync(r => r.Id == id && r.VolunteerId == volunteerId, ct)
                 ?? throw AppException.NotFound("İstek");
        if (pr.Status != PrivateRequestStatus.Accepted || pr.SessionId is null)
            throw AppException.Conflict("İstek kabul edilmemiş; randevu yok.");
        var session = await db.Sessions.FirstAsync(s => s.Id == pr.SessionId, ct);
        return (pr, session);
    }

    private async Task NotifyAsync(Guid id, Guid recipientId, CancellationToken ct)
    {
        var dto = await LoadAsync(id, recipientId, ct);
        await notifier.PrivateRequestUpdatedAsync(recipientId, dto);
    }

    private async Task<PrivateRequestDto> LoadAsync(Guid id, Guid userId, CancellationToken ct)
    {
        var r = await db.PrivateRequests.AsNoTracking()
            .Where(x => x.Id == id && (x.StudentId == userId || x.VolunteerId == userId))
            .Select(x => new
            {
                x.Id, x.Status, x.Kind, x.TopicCode,
                TopicName = x.Topic != null ? x.Topic.Topic : null,
                Subject = x.Topic != null ? x.Topic.Subject : null,
                x.Message, x.StudentId, StudentName = x.Student.FullName,
                Level = x.Student.StudentProfile != null ? (EducationLevel?)x.Student.StudentProfile.Level : null,
                Grade = x.Student.StudentProfile != null ? (int?)x.Student.StudentProfile.Grade : null,
                x.VolunteerId, VolunteerName = x.Volunteer.FullName,
                Department = x.Volunteer.VolunteerProfile != null ? x.Volunteer.VolunteerProfile.Department : "",
                Proposals = x.Proposals.OrderBy(p => p.CreatedAt).ToList(),
                Session = x.Session == null ? null : new { x.Session.Id, x.Session.Status, x.Session.StartsAt, x.Session.EndsAt, x.Session.CaptionsEnabled, x.Session.MeetingUrl },
                x.CreatedAt, x.UpdatedAt
            })
            .FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("İstek");

        var slots = await db.AvailabilitySlots.AsNoTracking().Where(s => s.VolunteerId == r.VolunteerId).ToListAsync(ct);
        var proposals = r.Proposals.Select(p => new ProposalDto(p.Id, p.ProposedBy, p.StartsAt, p.EndsAt, p.Note,
            WithinAvailability(slots, p.StartsAt, p.EndsAt), p.CreatedAt)).ToList();

        var myTurn = r.Status switch
        {
            PrivateRequestStatus.AwaitingVolunteer => r.VolunteerId == userId,
            PrivateRequestStatus.AwaitingStudent => r.StudentId == userId,
            _ => false
        };
        var session = r.Session is null ? null : new PrivateSessionDto(r.Session.Id, r.Session.Status, r.Session.StartsAt,
            r.Session.EndsAt, r.Session.CaptionsEnabled, r.Session.Status == SessionStatus.Live ? r.Session.MeetingUrl : null);

        return new PrivateRequestDto(r.Id, r.Status, r.Kind, r.TopicCode, r.TopicName, r.Subject, r.Message,
            r.StudentId, r.StudentName, r.Level, r.Grade, r.VolunteerId, r.VolunteerName, r.Department,
            myTurn, proposals[^1], proposals, session, r.CreatedAt, r.UpdatedAt);
    }

    private static bool WithinAvailability(List<AvailabilitySlot> slots, DateTime startsUtc, DateTime endsUtc)
    {
        var start = startsUtc + TurkeyOffset;
        var end = endsUtc + TurkeyOffset;
        if (start.Date != end.Date && end.TimeOfDay != TimeSpan.Zero) return false;
        var s = TimeOnly.FromDateTime(start);
        var e = end.TimeOfDay == TimeSpan.Zero && end.Date > start.Date ? TimeOnly.MaxValue : TimeOnly.FromDateTime(end);
        return slots.Any(x => x.DayOfWeek == start.DayOfWeek && x.StartTime <= s && e <= x.EndTime);
    }
}

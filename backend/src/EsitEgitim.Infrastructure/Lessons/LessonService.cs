using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Lessons;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using EsitEgitim.Infrastructure.Questions;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Lessons;

/// <summary>
/// Toplu açık dersler: eğitmen ders açar, öğrenciler kontenjan dahilinde kayıt olur,
/// eğitmen dersi başlatınca kayıtlılara bildirim gider. Kayıt/başlatma ders bazlı kilitle
/// sıraya alınır (tek sunucu varsayımı, anlık soru kuyruğundaki gibi).
/// </summary>
public class LessonService(AppDbContext db, INotifier notifier, QuestionLocks locks) : ILessonService
{
    /// <summary>Eğitmen dersi planlanan saatten en fazla bu kadar önce başlatabilir.</summary>
    public static readonly TimeSpan EarlyStart = TimeSpan.FromMinutes(15);
    public const int MaxUpcomingPerVolunteer = 5;
    public const int MaxEnrollmentsPerStudent = 10;

    public async Task<LessonDto> CreateAsync(Guid volunteerId, CreateLessonRequest request, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var startsAt = ToUtc(request.StartsAt);
        var endsAt = startsAt.AddMinutes(request.DurationMinutes);

        var errors = new ValidationErrors();
        if (startsAt <= now)
            errors.Add(nameof(request.StartsAt), "Başlangıç zamanı ileri bir tarih olmalı.");
        else if (startsAt > now.AddDays(60))
            errors.Add(nameof(request.StartsAt), "Ders en fazla 60 gün sonrası için açılabilir.");

        var topic = await db.CurriculumTopics.AsNoTracking().FirstOrDefaultAsync(t => t.Code == request.TopicCode, ct);
        if (topic is null)
            errors.Add(nameof(request.TopicCode), "Geçersiz konu kodu.");
        else if (!await db.VolunteerExpertises.AnyAsync(e => e.VolunteerId == volunteerId
                     && e.Kind == ExpertiseKind.Curriculum && e.Level == topic.Level && e.Subject == topic.Subject, ct))
            errors.Add(nameof(request.TopicCode), $"Profilinizde {topic.Level} {topic.Subject} yetkinliği yok.");
        errors.ThrowIfAny();

        var upcoming = await db.Sessions.CountAsync(s => s.VolunteerId == volunteerId
            && s.Type == SessionType.OpenLesson && s.Status == SessionStatus.Scheduled && s.EndsAt > now, ct);
        if (upcoming >= MaxUpcomingPerVolunteer)
            throw AppException.Conflict($"Aynı anda en fazla {MaxUpcomingPerVolunteer} yaklaşan açık dersiniz olabilir.");

        if (await db.Sessions.AnyAsync(s => s.VolunteerId == volunteerId
                && (s.Status == SessionStatus.Scheduled || s.Status == SessionStatus.Live)
                && s.StartsAt < endsAt && startsAt < s.EndsAt, ct))
            throw AppException.Conflict("Bu saatlerde başka bir dersiniz var.");

        var lesson = new Session
        {
            Type = SessionType.OpenLesson,
            Status = SessionStatus.Scheduled,
            VolunteerId = volunteerId,
            Title = request.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            TopicCode = topic!.Code,
            StartsAt = startsAt,
            EndsAt = endsAt,
            Capacity = request.Capacity
        };
        lesson.MeetingUrl = $"https://meet.jit.si/EsitEgitim-{lesson.Id:N}";
        db.Sessions.Add(lesson);
        await db.SaveChangesAsync(ct);

        return await LoadAsync(lesson.Id, volunteerId, ct);
    }

    public async Task<PagedResult<LessonDto>> SearchAsync(LessonQuery query, Guid userId, CancellationToken ct)
    {
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 50);
        var now = DateTime.UtcNow;

        var q = db.Sessions.AsNoTracking().Where(s => s.Type == SessionType.OpenLesson
            && (s.Status == SessionStatus.Scheduled || s.Status == SessionStatus.Live) && s.EndsAt > now);
        if (query.Level is { } level) q = q.Where(s => s.Topic!.Level == level);
        if (!string.IsNullOrWhiteSpace(query.Subject)) q = q.Where(s => s.Topic!.Subject == query.Subject);
        if (!string.IsNullOrWhiteSpace(query.TopicCode)) q = q.Where(s => s.TopicCode == query.TopicCode);
        if (query.OnlyAvailable) q = q.Where(s => s.Participants.Count < s.Capacity);

        var total = await q.CountAsync(ct);
        var items = await Project(q.OrderBy(s => s.StartsAt).Skip((page - 1) * pageSize).Take(pageSize), userId)
            .ToListAsync(ct);
        return new PagedResult<LessonDto>(items.Select(Finish).ToList(), page, pageSize, total);
    }

    public Task<LessonDto> GetAsync(Guid lessonId, Guid userId, CancellationToken ct) => LoadAsync(lessonId, userId, ct);

    public async Task<IReadOnlyList<LessonDto>> GetMineAsync(Guid userId, bool isVolunteer, CancellationToken ct)
    {
        var since = DateTime.UtcNow.AddDays(-7);
        var q = db.Sessions.AsNoTracking().Where(s => s.Type == SessionType.OpenLesson && s.EndsAt > since
            && (isVolunteer ? s.VolunteerId == userId : s.Participants.Any(p => p.StudentId == userId)));
        var items = await Project(q.OrderBy(s => s.StartsAt), userId).ToListAsync(ct);
        return items.Select(Finish).ToList();
    }

    public async Task<LessonDto> EnrollAsync(Guid lessonId, Guid studentId, CancellationToken ct)
    {
        using (await locks.AcquireAsync(lessonId, ct))
        {
            db.ChangeTracker.Clear();
            var lesson = await FindLessonAsync(lessonId, ct);
            if (lesson.Status is not (SessionStatus.Scheduled or SessionStatus.Live) || lesson.EndsAt <= DateTime.UtcNow)
                throw AppException.Conflict("Bu derse artık kayıt olunamaz.");
            if (lesson.Participants.Any(p => p.StudentId == studentId))
                throw AppException.Conflict("Bu derse zaten kayıtlısınız.");
            if (lesson.Participants.Count >= lesson.Capacity)
                throw AppException.Conflict("Dersin kontenjanı dolu.");

            var now = DateTime.UtcNow;
            var myLessons = db.Sessions.Where(s => s.Type == SessionType.OpenLesson
                && (s.Status == SessionStatus.Scheduled || s.Status == SessionStatus.Live) && s.EndsAt > now
                && s.Participants.Any(p => p.StudentId == studentId));
            if (await myLessons.CountAsync(ct) >= MaxEnrollmentsPerStudent)
                throw AppException.Conflict($"Aynı anda en fazla {MaxEnrollmentsPerStudent} derse kayıtlı olabilirsiniz.");
            if (await myLessons.AnyAsync(s => s.StartsAt < lesson.EndsAt && lesson.StartsAt < s.EndsAt, ct))
                throw AppException.Conflict("Bu saatlerde kayıtlı olduğunuz başka bir ders var.");

            lesson.Participants.Add(new SessionParticipant { SessionId = lesson.Id, StudentId = studentId });
            // Duyma engelli bir öğrenci katılınca derste canlı altyazı açılır
            if (await db.StudentProfiles.AnyAsync(p => p.UserId == studentId && p.NeedsCaptions, ct))
                lesson.CaptionsEnabled = true;
            await db.SaveChangesAsync(ct);
        }
        return await LoadAsync(lessonId, studentId, ct);
    }

    public async Task<LessonDto> LeaveAsync(Guid lessonId, Guid studentId, CancellationToken ct)
    {
        using (await locks.AcquireAsync(lessonId, ct))
        {
            db.ChangeTracker.Clear();
            var lesson = await FindLessonAsync(lessonId, ct);
            var me = lesson.Participants.FirstOrDefault(p => p.StudentId == studentId)
                     ?? throw AppException.Conflict("Bu derse kayıtlı değilsiniz.");
            if (lesson.Status != SessionStatus.Scheduled)
                throw AppException.Conflict("Yalnızca başlamamış dersten kayıt silinebilir.");

            db.SessionParticipants.Remove(me);
            lesson.Participants.Remove(me);
            var remaining = lesson.Participants.Select(x => x.StudentId).ToList();
            lesson.CaptionsEnabled = await db.StudentProfiles.AnyAsync(p => p.NeedsCaptions && remaining.Contains(p.UserId), ct);
            await db.SaveChangesAsync(ct);
        }
        return await LoadAsync(lessonId, studentId, ct);
    }

    public async Task<LessonDto> StartAsync(Guid lessonId, Guid volunteerId, CancellationToken ct)
    {
        List<Guid> students;
        using (await locks.AcquireAsync(lessonId, ct))
        {
            db.ChangeTracker.Clear();
            var lesson = await FindOwnLessonAsync(lessonId, volunteerId, ct);
            var now = DateTime.UtcNow;
            if (lesson.Status != SessionStatus.Scheduled)
                throw AppException.Conflict($"Ders '{lesson.Status}' durumunda; başlatılamaz.");
            if (now < lesson.StartsAt - EarlyStart)
                throw AppException.Conflict($"Ders en erken planlanan saatten {EarlyStart.TotalMinutes:0} dk önce başlatılabilir.");
            if (now >= lesson.EndsAt)
                throw AppException.Conflict("Dersin süresi geçmiş.");

            // Ders boyunca eğitmene anlık soru çağrısı düşmesin
            var volunteer = await db.VolunteerProfiles.FirstAsync(v => v.UserId == volunteerId, ct);
            if (volunteer.Presence == PresenceStatus.Busy)
                throw AppException.Conflict("Aktif bir çağrınız veya oturumunuz varken ders başlatılamaz.");
            volunteer.Presence = PresenceStatus.Busy;

            lesson.Status = SessionStatus.Live;
            if (now < lesson.StartsAt) lesson.StartsAt = now; // erken başladıysa gerçek başlangıç
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                throw AppException.Conflict("Bu sırada size bir çağrı düştü; çağrıyı yanıtlayıp tekrar deneyin.");
            }
            students = lesson.Participants.Select(p => p.StudentId).ToList();
        }

        var dto = await LoadAsync(lessonId, volunteerId, ct);
        await notifier.PresenceChangedAsync(volunteerId, PresenceStatus.Busy);
        await notifier.LessonStartedAsync(students, new LessonEventDto(dto.Id, dto.Title, dto.StartsAt, dto.MeetingUrl));
        return dto;
    }

    public async Task<LessonDto> CompleteAsync(Guid lessonId, Guid volunteerId, CancellationToken ct)
    {
        using (await locks.AcquireAsync(lessonId, ct))
        {
            db.ChangeTracker.Clear();
            var lesson = await FindOwnLessonAsync(lessonId, volunteerId, ct);
            if (lesson.Status != SessionStatus.Live)
                throw AppException.Conflict($"Ders '{lesson.Status}' durumunda; bitirilecek canlı ders yok.");

            var now = DateTime.UtcNow;
            lesson.Status = SessionStatus.Completed;
            lesson.EndsAt = now > lesson.StartsAt ? now : lesson.StartsAt.AddSeconds(1);

            var volunteer = await db.VolunteerProfiles.FirstAsync(v => v.UserId == volunteerId, ct);
            if (volunteer.Presence == PresenceStatus.Busy) volunteer.Presence = PresenceStatus.Available;
            await db.SaveChangesAsync(ct);
        }

        await notifier.SessionEndedAsync(lessonId);
        await notifier.PresenceChangedAsync(volunteerId, PresenceStatus.Available);
        return await LoadAsync(lessonId, volunteerId, ct);
    }

    public async Task<LessonDto> CancelAsync(Guid lessonId, Guid volunteerId, CancellationToken ct)
    {
        List<Guid> students;
        using (await locks.AcquireAsync(lessonId, ct))
        {
            db.ChangeTracker.Clear();
            var lesson = await FindOwnLessonAsync(lessonId, volunteerId, ct);
            if (lesson.Status != SessionStatus.Scheduled)
                throw AppException.Conflict("Yalnızca başlamamış ders iptal edilebilir; canlı dersi bitirin.");
            lesson.Status = SessionStatus.Cancelled;
            await db.SaveChangesAsync(ct);
            students = lesson.Participants.Select(p => p.StudentId).ToList();
        }

        var dto = await LoadAsync(lessonId, volunteerId, ct);
        await notifier.LessonCancelledAsync(students, new LessonEventDto(dto.Id, dto.Title, dto.StartsAt, null));
        return dto;
    }

    // ---------------------------------------------------------------- Yardımcılar

    private async Task<Session> FindLessonAsync(Guid lessonId, CancellationToken ct) =>
        await db.Sessions.Include(s => s.Participants)
            .FirstOrDefaultAsync(s => s.Id == lessonId && s.Type == SessionType.OpenLesson, ct)
        ?? throw AppException.NotFound("Ders");

    private async Task<Session> FindOwnLessonAsync(Guid lessonId, Guid volunteerId, CancellationToken ct)
    {
        var lesson = await FindLessonAsync(lessonId, ct);
        return lesson.VolunteerId == volunteerId ? lesson : throw AppException.NotFound("Ders");
    }

    private async Task<LessonDto> LoadAsync(Guid lessonId, Guid userId, CancellationToken ct)
    {
        var dto = await Project(db.Sessions.AsNoTracking()
                .Where(s => s.Id == lessonId && s.Type == SessionType.OpenLesson), userId)
            .FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("Ders");
        return Finish(dto);
    }

    private static IQueryable<LessonRow> Project(IQueryable<Session> q, Guid userId) =>
        q.Select(s => new LessonRow(
            new LessonDto(s.Id, s.Title, s.Description, s.TopicCode,
                s.Topic != null ? s.Topic.Topic : null,
                s.Topic != null ? s.Topic.Subject : null,
                s.Topic != null ? s.Topic.Level : null,
                s.Topic != null ? s.Topic.Grade : null,
                s.VolunteerId, s.Volunteer.FullName,
                s.Volunteer.VolunteerProfile != null ? s.Volunteer.VolunteerProfile.RatingAverage : 0,
                s.StartsAt, s.EndsAt, s.Capacity, s.Participants.Count, s.Status, s.CaptionsEnabled,
                s.Participants.Any(p => p.StudentId == userId),
                s.MeetingUrl),
            s.VolunteerId == userId));

    /// <summary>Video linki yalnızca ders canlıyken eğitmene ve kayıtlı öğrencilere gösterilir.</summary>
    private static LessonDto Finish(LessonRow row) =>
        row.Lesson.Status == SessionStatus.Live && (row.IsOwner || row.Lesson.IsEnrolled)
            ? row.Lesson
            : row.Lesson with { MeetingUrl = null };

    private sealed record LessonRow(LessonDto Lesson, bool IsOwner);

    private static DateTime ToUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };
}

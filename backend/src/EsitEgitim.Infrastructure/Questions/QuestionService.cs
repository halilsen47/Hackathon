using System.Collections.Concurrent;
using EsitEgitim.Core.Application.Ai;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace EsitEgitim.Infrastructure.Questions;

public class QueueOptions
{
    public const string Section = "Queue";
    /// <summary>Eğitmenin çağrıya yanıt verme süresi.</summary>
    public int OfferTimeoutSeconds { get; set; } = 30;
    /// <summary>Bir eşleştirme turunda sıraya alınan en fazla eğitmen.</summary>
    public int MaxOffersPerRound { get; set; } = 5;
    /// <summary>Yapay zekaya sıralatılan en fazla aday.</summary>
    public int MaxCandidates { get; set; } = 20;
}

/// <summary>
/// Aynı soru (veya aynı öğrenci) üzerinde eşzamanlı işlemleri sıraya sokar.
/// Tek sunucu varsayımıyla bellekte tutulur.
/// </summary>
public class QuestionLocks
{
    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> _locks = new();

    public async Task<IDisposable> AcquireAsync(Guid key, CancellationToken ct)
    {
        var semaphore = _locks.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
        await semaphore.WaitAsync(ct);
        return new Releaser(semaphore);
    }

    private sealed class Releaser(SemaphoreSlim semaphore) : IDisposable
    {
        public void Dispose() => semaphore.Release();
    }
}

public class QuestionService(
    AppDbContext db,
    IAiClient ai,
    INotifier notifier,
    QuestionLocks locks,
    IOptions<QueueOptions> options,
    ILogger<QuestionService> logger) : IQuestionService
{
    private readonly QueueOptions _opt = options.Value;

    private static readonly QuestionStatus[] OpenStatuses =
    [
        QuestionStatus.Created, QuestionStatus.Analyzing, QuestionStatus.Matching,
        QuestionStatus.Offered, QuestionStatus.InSession
    ];

    // ---------------------------------------------------------------- Öğrenci

    public Task<QuestionDto> CreateAsync(Guid studentId, CreateQuestionRequest request, CancellationToken ct) =>
        CreateCoreAsync(studentId, request.Text.Trim(), request.Subject, null, ct);

    public Task<QuestionDto> CreateWithImageAsync(Guid studentId, string? text, string? subject, byte[] image, string contentType, CancellationToken ct) =>
        CreateCoreAsync(studentId, (text ?? "").Trim(), subject, new QuestionImageFile(image, contentType), ct);

    /// <summary>Fotoğraflı soruda metin bundan kısaysa konu analizi için fotoğraf okutulur.</summary>
    private const int MinAnalyzableText = 10;

    private async Task<QuestionDto> CreateCoreAsync(Guid studentId, string text, string? subjectHint, QuestionImageFile? image, CancellationToken ct)
    {
        Guid questionId;
        using (await locks.AcquireAsync(studentId, ct))
        {
            var student = await db.StudentProfiles.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == studentId, ct)
                          ?? throw AppException.NotFound("Öğrenci profili");

            if (await db.QuestionRequests.AnyAsync(q => q.StudentId == studentId && OpenStatuses.Contains(q.Status), ct))
                throw AppException.Conflict("Zaten açık bir sorunuz var. Önce onu tamamlayın veya iptal edin.");

            var question = new QuestionRequest
            {
                StudentId = studentId,
                Text = text,
                HasImage = image is not null,
                Status = QuestionStatus.Analyzing
            };
            db.QuestionRequests.Add(question);
            if (image is not null)
                db.QuestionImages.Add(new QuestionImage { QuestionRequestId = question.Id, Data = image.Data, ContentType = image.ContentType });
            await db.SaveChangesAsync(ct);
            questionId = question.Id;

            // 0) Fotoğraflı ve metni kısa soru: konu analizi için fotoğraftaki soru okunur
            if (image is not null && text.Length < MinAnalyzableText)
            {
                var read = await ai.SolveAsync(new AiSolveRequest(Convert.ToBase64String(image.Data), image.ContentType,
                    text.Length > 0 ? text : null, new AiSolveStudent(student.Level, student.Grade)), ct);
                var recognized = (read.RecognizedText ?? "").Trim();
                if (string.IsNullOrWhiteSpace(subjectHint)) subjectHint = read.Subject;
                if (recognized.Length > 0)
                {
                    var combined = text.Length > 0 ? text + "\n" + recognized : recognized;
                    question.Text = combined.Length > 4000 ? combined[..4000] : combined;
                }
                else if (text.Length == 0)
                    question.Text = "Fotoğraftaki soru";
            }

            // 1) Yapay zeka: konu ve zorluk
            var analysis = question.Text.Length >= MinAnalyzableText
                ? await ai.AnalyzeAsync(new AnalyzeRequest(question.Text, student.Level, student.Grade), ct)
                : new AnalyzeResult(null, 3, 0);
            var topicCode = analysis.TopicCode is { } code
                            && await db.CurriculumTopics.AnyAsync(t => t.Code == code && t.Level == student.Level, ct)
                ? code
                : null;

            // Ders ipucu (sorunun/fotoğrafın yapay zekayla okunmasından) konu analiziyle çelişirse ipucu esas alınır:
            // metin/embedding analizi fotoğrafı görmez, ipucu görür.
            question.SubjectHint = await NormalizeSubjectAsync(subjectHint, student.Level, ct);
            if (topicCode is not null && question.SubjectHint is { } hint
                && !await db.CurriculumTopics.AnyAsync(t => t.Code == topicCode && t.Subject == hint, ct))
                topicCode = null;
            question.TopicCode = topicCode;
            question.Difficulty = Math.Clamp(analysis.Difficulty, 1, 5);
            question.AnalysisConfidence = Math.Clamp(analysis.Confidence, 0, 1);
            question.Status = QuestionStatus.Matching;
            await db.SaveChangesAsync(ct);
        }

        // 2) Eşleştirme ve ilk teklif
        using (await locks.AcquireAsync(questionId, ct))
            await DispatchNextCoreAsync(questionId, ct);

        return await LoadDtoAsync(questionId, ct);
    }

    public async Task<QuestionDto?> GetCurrentForStudentAsync(Guid studentId, CancellationToken ct)
    {
        var id = await db.QuestionRequests.AsNoTracking()
            .Where(q => q.StudentId == studentId && OpenStatuses.Contains(q.Status))
            .OrderByDescending(q => q.CreatedAt).Select(q => (Guid?)q.Id).FirstOrDefaultAsync(ct);
        return id is null ? null : await LoadDtoAsync(id.Value, ct);
    }

    public async Task<QuestionDto> CancelAsync(Guid questionId, Guid studentId, CancellationToken ct)
    {
        Guid? releasedVolunteer = null, withdrawnOffer = null;
        using (await locks.AcquireAsync(questionId, ct))
        {
            db.ChangeTracker.Clear();
            var q = await db.QuestionRequests.Include(x => x.Offers)
                        .FirstOrDefaultAsync(x => x.Id == questionId && x.StudentId == studentId, ct)
                    ?? throw AppException.NotFound("Soru");

            if (q.Status is not (QuestionStatus.Created or QuestionStatus.Analyzing
                or QuestionStatus.Matching or QuestionStatus.Offered))
                throw AppException.Conflict($"Soru '{q.Status}' durumunda; iptal edilemez.");

            var now = DateTime.UtcNow;
            q.Status = QuestionStatus.Cancelled;
            q.ClosedAt = now;

            foreach (var offer in q.Offers.Where(o => o.Status == OfferStatus.Pending))
            {
                if (offer.OfferedAt != null)
                    (releasedVolunteer, withdrawnOffer) = (offer.VolunteerId, offer.Id);
                offer.Status = OfferStatus.Skipped;
                offer.RespondedAt = now;
            }

            if (releasedVolunteer is { } vid)
                await ReleaseVolunteerAsync(vid, PresenceStatus.Available, ct);

            await db.SaveChangesAsync(ct);
        }

        if (releasedVolunteer is { } v && withdrawnOffer is { } o)
        {
            await notifier.OfferWithdrawnAsync(v, o, "cancelled");
            await notifier.PresenceChangedAsync(v, PresenceStatus.Available);
        }
        return await LoadDtoAsync(questionId, ct);
    }

    // ---------------------------------------------------------------- Ortak

    public async Task<QuestionDto> GetAsync(Guid questionId, Guid userId, bool isAdmin, CancellationToken ct)
    {
        var allowed = isAdmin || await db.QuestionRequests.AnyAsync(q => q.Id == questionId
            && (q.StudentId == userId || q.Offers.Any(o => o.VolunteerId == userId && o.OfferedAt != null)), ct);
        if (!allowed) throw AppException.NotFound("Soru");
        return await LoadDtoAsync(questionId, ct);
    }

    public async Task<QuestionImageFile> GetImageAsync(Guid questionId, Guid userId, bool isAdmin, CancellationToken ct)
    {
        var allowed = isAdmin || await db.QuestionRequests.AnyAsync(q => q.Id == questionId
            && (q.StudentId == userId || q.Offers.Any(o => o.VolunteerId == userId && o.OfferedAt != null)), ct);
        if (!allowed) throw AppException.NotFound("Soru");
        return await db.QuestionImages.AsNoTracking()
                   .Where(i => i.QuestionRequestId == questionId)
                   .Select(i => new QuestionImageFile(i.Data, i.ContentType))
                   .FirstOrDefaultAsync(ct)
               ?? throw AppException.NotFound("Soru fotoğrafı");
    }

    public async Task<QuestionDto> CompleteAsync(Guid questionId, Guid userId, CancellationToken ct)
    {
        Guid studentId, volunteerId, sessionId;
        using (await locks.AcquireAsync(questionId, ct))
        {
            db.ChangeTracker.Clear();
            var q = await db.QuestionRequests.Include(x => x.Session)
                        .FirstOrDefaultAsync(x => x.Id == questionId, ct)
                    ?? throw AppException.NotFound("Soru");

            if (q.Session is null || (userId != q.StudentId && userId != q.Session.VolunteerId))
                throw AppException.NotFound("Soru");
            if (q.Status != QuestionStatus.InSession)
                throw AppException.Conflict($"Soru '{q.Status}' durumunda; bitirilecek aktif bir oturum yok.");

            var now = DateTime.UtcNow;
            q.Status = QuestionStatus.Completed;
            q.ClosedAt = now;
            q.Session.Status = SessionStatus.Completed;
            q.Session.EndsAt = now > q.Session.StartsAt ? now : q.Session.StartsAt.AddSeconds(1);

            await ReleaseVolunteerAsync(q.Session.VolunteerId, PresenceStatus.Available, ct);
            await db.SaveChangesAsync(ct);
            (studentId, volunteerId, sessionId) = (q.StudentId, q.Session.VolunteerId, q.Session.Id);
        }

        await notifier.SessionEndedAsync(sessionId);
        var dto = await LoadDtoAsync(questionId, ct);
        await notifier.QuestionUpdatedAsync(studentId, dto);
        await notifier.QuestionUpdatedAsync(volunteerId, dto);
        await notifier.PresenceChangedAsync(volunteerId, PresenceStatus.Available);
        return dto;
    }

    // ---------------------------------------------------------------- Eğitmen

    public async Task<PresenceStatus> SetPresenceAsync(Guid volunteerId, PresenceStatus presence, CancellationToken ct)
    {
        if (presence is not (PresenceStatus.Available or PresenceStatus.Offline))
            throw new AppException(400, "Durum yalnızca 'Available' veya 'Offline' olabilir.");

        var volunteer = await db.VolunteerProfiles.FirstOrDefaultAsync(v => v.UserId == volunteerId, ct)
                        ?? throw AppException.NotFound("Gönüllü profili");
        if (volunteer.Presence == PresenceStatus.Busy)
            throw AppException.Conflict("Aktif bir çağrınız veya oturumunuz varken durum değiştirilemez.");

        volunteer.Presence = presence;
        volunteer.LastSeenAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return presence;
    }

    public async Task<IncomingOfferDto?> GetCurrentOfferAsync(Guid volunteerId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var offer = await db.QuestionOffers.AsNoTracking()
            .Include(o => o.QuestionRequest).ThenInclude(q => q.Topic)
            .Include(o => o.QuestionRequest).ThenInclude(q => q.Student).ThenInclude(s => s.StudentProfile)
            .Where(o => o.VolunteerId == volunteerId && o.Status == OfferStatus.Pending
                        && o.OfferedAt != null && o.ExpiresAt > now)
            .FirstOrDefaultAsync(ct);
        return offer is null ? null : ToIncomingOffer(offer, offer.QuestionRequest);
    }

    public async Task<QuestionDto> AcceptOfferAsync(Guid offerId, Guid volunteerId, CancellationToken ct)
    {
        var questionId = await FindOwnOfferQuestionAsync(offerId, volunteerId, ct);
        Guid studentId;
        using (await locks.AcquireAsync(questionId, ct))
        {
            db.ChangeTracker.Clear();
            var offer = await db.QuestionOffers.FirstAsync(o => o.Id == offerId, ct);
            EnsureActive(offer);

            var q = await db.QuestionRequests
                .Include(x => x.Topic)
                .Include(x => x.Offers)
                .Include(x => x.Student).ThenInclude(s => s.StudentProfile)
                .FirstAsync(x => x.Id == questionId, ct);

            var now = DateTime.UtcNow;
            offer.Status = OfferStatus.Accepted;
            offer.RespondedAt = now;
            foreach (var queued in q.Offers.Where(o => o.Status == OfferStatus.Pending && o.Id != offer.Id))
                queued.Status = OfferStatus.Skipped;

            var session = new Session
            {
                Type = SessionType.Instant,
                Status = SessionStatus.Live,
                VolunteerId = volunteerId,
                Title = q.Topic?.Topic ?? "Anlık soru çözümü",
                TopicCode = q.TopicCode,
                StartsAt = now,
                EndsAt = now.AddHours(1),
                Capacity = 1,
                CaptionsEnabled = q.Student.StudentProfile?.NeedsCaptions ?? false
            };
            session.MeetingUrl = $"https://meet.jit.si/EsitEgitim-{session.Id:N}";
            session.Participants.Add(new SessionParticipant { SessionId = session.Id, StudentId = q.StudentId });
            db.Sessions.Add(session);

            q.Status = QuestionStatus.InSession;
            q.SessionId = session.Id;
            await db.SaveChangesAsync(ct);
            studentId = q.StudentId;
        }

        var dto = await LoadDtoAsync(questionId, ct);
        await notifier.QuestionUpdatedAsync(studentId, dto);
        return dto;
    }

    public async Task RejectOfferAsync(Guid offerId, Guid volunteerId, CancellationToken ct)
    {
        var questionId = await FindOwnOfferQuestionAsync(offerId, volunteerId, ct);
        using (await locks.AcquireAsync(questionId, ct))
        {
            db.ChangeTracker.Clear();
            var offer = await db.QuestionOffers.FirstAsync(o => o.Id == offerId, ct);
            EnsureActive(offer);

            offer.Status = OfferStatus.Rejected;
            offer.RespondedAt = DateTime.UtcNow;
            await ReleaseVolunteerAsync(volunteerId, PresenceStatus.Available, ct);
            await db.SaveChangesAsync(ct);

            await notifier.PresenceChangedAsync(volunteerId, PresenceStatus.Available);
            await DispatchNextCoreAsync(questionId, ct);
        }
    }

    // ---------------------------------------------------------------- Arka plan

    public async Task<int> ExpireOffersAsync(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var expired = await db.QuestionOffers.AsNoTracking()
            .Where(o => o.Status == OfferStatus.Pending && o.OfferedAt != null && o.ExpiresAt < now)
            .Select(o => new { o.Id, o.QuestionRequestId, o.VolunteerId })
            .ToListAsync(ct);

        foreach (var e in expired)
        {
            using (await locks.AcquireAsync(e.QuestionRequestId, ct))
            {
                db.ChangeTracker.Clear();
                var offer = await db.QuestionOffers.FirstAsync(o => o.Id == e.Id, ct);
                if (offer.Status != OfferStatus.Pending || offer.ExpiresAt >= DateTime.UtcNow)
                    continue;

                offer.Status = OfferStatus.TimedOut;
                offer.RespondedAt = DateTime.UtcNow;
                // Yanıt vermeyen eğitmen muhtemelen ekran başında değil: tekrar
                // çağrı almasın diye çevrimdışı yapılır.
                await ReleaseVolunteerAsync(e.VolunteerId, PresenceStatus.Offline, ct);
                await db.SaveChangesAsync(ct);

                await notifier.OfferWithdrawnAsync(e.VolunteerId, e.Id, "timeout");
                await notifier.PresenceChangedAsync(e.VolunteerId, PresenceStatus.Offline);
                await DispatchNextCoreAsync(e.QuestionRequestId, ct);
            }
        }
        return expired.Count;
    }

    // ---------------------------------------------------------------- Çekirdek

    /// <summary>
    /// Sıradaki eğitmene teklif eder. Sıra biterse yeni aday arar; aday yoksa
    /// soru NoVolunteer olur. Çağıran, soru kilidini tutmalıdır.
    /// </summary>
    private async Task DispatchNextCoreAsync(Guid questionId, CancellationToken ct)
    {
        for (var guard = 0; guard < 100; guard++)
        {
            db.ChangeTracker.Clear();
            var q = await db.QuestionRequests
                .Include(x => x.Topic)
                .Include(x => x.Student).ThenInclude(s => s.StudentProfile)
                .FirstAsync(x => x.Id == questionId, ct);

            if (q.Status is not (QuestionStatus.Matching or QuestionStatus.Offered))
                return;

            var next = await db.QuestionOffers
                .Where(o => o.QuestionRequestId == questionId && o.Status == OfferStatus.Pending && o.OfferedAt == null)
                .OrderBy(o => o.Rank).FirstOrDefaultAsync(ct);

            if (next is null)
            {
                if (await BuildOffersAsync(q, ct) > 0)
                    continue;

                q.Status = QuestionStatus.NoVolunteer;
                q.ClosedAt = DateTime.UtcNow;
                await db.SaveChangesAsync(ct);
                await notifier.QuestionUpdatedAsync(q.StudentId, await LoadDtoAsync(questionId, ct));
                return;
            }

            var volunteer = await db.VolunteerProfiles.FirstOrDefaultAsync(v => v.UserId == next.VolunteerId, ct);
            if (volunteer is null || volunteer.ApprovalStatus != VolunteerApprovalStatus.Approved
                                  || volunteer.Presence != PresenceStatus.Available)
            {
                next.Status = OfferStatus.Skipped;
                await db.SaveChangesAsync(ct);
                continue;
            }

            // Eğitmeni rezerve et. RowVersion sayesinde başka bir soru aynı anda
            // aynı eğitmeni almaya çalışırsa biri DbUpdateConcurrencyException alır.
            var now = DateTime.UtcNow;
            volunteer.Presence = PresenceStatus.Busy;
            next.OfferedAt = now;
            next.ExpiresAt = now.AddSeconds(_opt.OfferTimeoutSeconds);
            q.Status = QuestionStatus.Offered;
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                logger.LogInformation("Eğitmen {VolunteerId} başka bir çağrıya rezerve edildi; sıradakine geçiliyor.", next.VolunteerId);
                db.ChangeTracker.Clear();
                await db.QuestionOffers.Where(o => o.Id == next.Id)
                    .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OfferStatus.Skipped), ct);
                continue;
            }

            await notifier.QuestionOfferedAsync(volunteer.UserId, ToIncomingOffer(next, q));
            await notifier.PresenceChangedAsync(volunteer.UserId, PresenceStatus.Busy);
            await notifier.QuestionUpdatedAsync(q.StudentId, await LoadDtoAsync(questionId, ct));
            return;
        }
        logger.LogError("Soru {QuestionId} için dağıtım döngüsü sınırı aşıldı.", questionId);
    }

    /// <summary>
    /// Kesin kurallarla aday eğitmenleri bulur (onaylı, müsait, kademe ve ders
    /// uyumlu, daha önce denenmemiş), yapay zekaya sıralatır ve ilk N'ini sıraya ekler.
    /// </summary>
    private async Task<int> BuildOffersAsync(QuestionRequest q, CancellationToken ct)
    {
        var profile = q.Student.StudentProfile ?? throw AppException.NotFound("Öğrenci profili");
        var subject = q.Topic?.Subject ?? q.SubjectHint;

        var tried = await db.QuestionOffers.Where(o => o.QuestionRequestId == q.Id)
            .Select(o => o.VolunteerId).ToListAsync(ct);

        var candidates = await db.VolunteerProfiles.AsNoTracking()
            .Include(v => v.Expertises)
            .Where(v => v.ApprovalStatus == VolunteerApprovalStatus.Approved
                        && v.Presence == PresenceStatus.Available
                        && !v.User.IsBanned
                        && v.UserId != q.StudentId
                        && !tried.Contains(v.UserId)
                        && v.Expertises.Any(e => e.Kind == ExpertiseKind.Curriculum
                                                 && e.Level == profile.Level
                                                 && (subject == null || e.Subject == subject)))
            .OrderByDescending(v => v.RatingAverage)
            .Take(_opt.MaxCandidates)
            .ToListAsync(ct);

        if (candidates.Count == 0) return 0;

        var ranking = await ai.RankAsync(new RankRequest(
            new RankQuestion(q.Text, q.TopicCode, subject, profile.Level, profile.Grade, q.Difficulty),
            candidates.Select(c => new RankCandidate(
                c.UserId, c.Department, c.University, c.RatingAverage, c.RatingCount,
                c.Expertises.Select(e => new RankExpertise(e.Kind, e.Level, e.Subject, e.TopicCode, e.MentorshipField)).ToList(),
                BioForAi(c.Bio)
            )).ToList()), ct);

        // Yapay zekanın bilmediğimiz Id döndürmesine veya bir adayı atlamasına karşı koruma
        var ids = candidates.Select(c => c.UserId).ToHashSet();
        var ordered = ranking.OrderByDescending(r => r.Score).Where(r => ids.Remove(r.VolunteerId)).ToList();
        ordered.AddRange(ids.Select(id => new RankedVolunteer(id, 0)));

        var rank = await db.QuestionOffers.Where(o => o.QuestionRequestId == q.Id)
            .MaxAsync(o => (int?)o.Rank, ct) ?? 0;
        foreach (var r in ordered.Take(_opt.MaxOffersPerRound))
            db.QuestionOffers.Add(new QuestionOffer
            {
                QuestionRequestId = q.Id,
                VolunteerId = r.VolunteerId,
                Rank = ++rank,
                Score = Math.Clamp(r.Score, 0, 1)
            });
        await db.SaveChangesAsync(ct);
        return Math.Min(ordered.Count, _opt.MaxOffersPerRound);
    }

    // ---------------------------------------------------------------- Yardımcılar

    /// <summary>
    /// Yapay zekanın/istemcinin verdiği ders adını öğrencinin kademesindeki müfredat derslerinden birine
    /// çevirir (ör. "fizik" → "Fizik", ortaokulda "Fizik" → "Fen Bilimleri", "Geometri" → "Matematik").
    /// Eşleşmezse null: eşleştirme ders süzgeci olmadan yapılır.
    /// </summary>
    private async Task<string?> NormalizeSubjectAsync(string? hint, EducationLevel level, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(hint)) return null;
        var tr = System.Globalization.CultureInfo.GetCultureInfo("tr-TR");
        var key = hint.Trim().ToLower(tr);
        var subjects = await db.CurriculumTopics.AsNoTracking().Where(t => t.Level == level)
            .Select(t => t.Subject).Distinct().ToListAsync(ct);

        string? Find(string name) => subjects.FirstOrDefault(s => s.ToLower(tr) == name);
        return Find(key) ?? key switch
        {
            "geometri" => Find("matematik"),
            "fizik" or "kimya" or "biyoloji" or "fen" => Find("fen bilimleri"),
            "fen bilimleri" => null,
            "edebiyat" or "türk dili ve edebiyatı" => Find("türkçe"),
            _ => null
        };
    }

    /// <summary>Yapay zekaya giden bio: boşsa null, en fazla 500 karakter.</summary>
    private static string? BioForAi(string? bio)
    {
        if (string.IsNullOrWhiteSpace(bio)) return null;
        bio = bio.Trim();
        return bio.Length <= MaxBioForAi ? bio : bio[..MaxBioForAi];
    }

    private const int MaxBioForAi = 500;

    private async Task ReleaseVolunteerAsync(Guid volunteerId, PresenceStatus to, CancellationToken ct)
    {
        var volunteer = await db.VolunteerProfiles.FirstOrDefaultAsync(v => v.UserId == volunteerId, ct);
        if (volunteer?.Presence == PresenceStatus.Busy)
            volunteer.Presence = to;
    }

    private async Task<Guid> FindOwnOfferQuestionAsync(Guid offerId, Guid volunteerId, CancellationToken ct) =>
        await db.QuestionOffers.AsNoTracking()
            .Where(o => o.Id == offerId && o.VolunteerId == volunteerId)
            .Select(o => (Guid?)o.QuestionRequestId).FirstOrDefaultAsync(ct)
        ?? throw AppException.NotFound("Çağrı");

    private static void EnsureActive(QuestionOffer offer)
    {
        if (offer.Status != OfferStatus.Pending || offer.OfferedAt is null || offer.ExpiresAt < DateTime.UtcNow)
            throw AppException.Conflict("Bu çağrı artık geçerli değil (süresi doldu, iptal edildi veya yanıtlandı).");
    }

    private static IncomingOfferDto ToIncomingOffer(QuestionOffer offer, QuestionRequest q)
    {
        var profile = q.Student.StudentProfile!;
        return new IncomingOfferDto(
            offer.Id, q.Id, q.Text, q.TopicCode, q.Topic?.Topic, q.Topic?.Subject ?? q.SubjectHint,
            profile.Level, profile.Grade, q.Difficulty,
            q.Student.FullName.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "",
            profile.NeedsCaptions, offer.ExpiresAt!.Value, q.HasImage);
    }

    private async Task<QuestionDto> LoadDtoAsync(Guid questionId, CancellationToken ct)
    {
        var q = await db.QuestionRequests.AsNoTracking()
            .Include(x => x.Topic)
            .Include(x => x.Student)
            .Include(x => x.Offers)
            .Include(x => x.Session).ThenInclude(s => s!.Volunteer)
            .AsSplitQuery()
            .FirstAsync(x => x.Id == questionId, ct);

        var session = q.Session is null
            ? null
            : new SessionInfoDto(q.Session.Id, q.Session.Title, q.Session.MeetingUrl,
                q.Session.VolunteerId, q.Session.Volunteer.FullName,
                q.StudentId, q.Student.FullName, q.Session.CaptionsEnabled, q.Session.StartsAt, q.Session.Status);

        return new QuestionDto(q.Id, q.Text, q.Status, q.TopicCode, q.Topic?.Topic, q.Topic?.Subject ?? q.SubjectHint,
            q.Difficulty, q.AnalysisConfidence, q.Offers.Count(o => o.OfferedAt != null),
            q.CreatedAt, q.ClosedAt, session, q.HasImage);
    }
}

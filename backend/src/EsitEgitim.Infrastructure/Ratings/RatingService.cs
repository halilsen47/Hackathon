using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Ratings;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Ratings;

/// <summary>
/// Oturum sonu çift yönlü puanlama. Öğrenci eğitmeni, eğitmen öğrenciyi puanlar.
/// Bitişten sonra 7 gün içinde, her kişi için bir kez. Eğitmen puanı eşleştirmede kullanılır.
/// </summary>
public class RatingService(AppDbContext db) : IRatingService
{
    public static readonly TimeSpan RatingWindow = TimeSpan.FromDays(7);

    public async Task<RatingDto> CreateAsync(Guid sessionId, Guid raterId, CreateRatingRequest request, CancellationToken ct)
    {
        var session = await db.Sessions.AsNoTracking().Include(s => s.Participants)
                          .FirstOrDefaultAsync(s => s.Id == sessionId, ct)
                      ?? throw AppException.NotFound("Oturum");

        var isVolunteer = session.VolunteerId == raterId;
        var isStudent = session.Participants.Any(p => p.StudentId == raterId);
        if (!isVolunteer && !isStudent)
            throw AppException.NotFound("Oturum");

        if (session.Status != SessionStatus.Completed)
            throw AppException.Conflict("Yalnızca tamamlanmış oturumlar puanlanabilir.");
        if (DateTime.UtcNow > session.EndsAt + RatingWindow)
            throw AppException.Conflict("Puanlama süresi (oturumdan sonra 7 gün) doldu.");

        Guid rateeId;
        if (isStudent)
        {
            if (request.RateeId is { } r && r != session.VolunteerId)
                throw new AppException(400, "Öğrenci yalnızca oturumun eğitmenini puanlayabilir.");
            rateeId = session.VolunteerId;
        }
        else if (request.RateeId is { } r)
        {
            if (session.Participants.All(p => p.StudentId != r))
                throw new AppException(400, "Puanlanan kişi bu oturumun katılımcısı değil.");
            rateeId = r;
        }
        else if (session.Participants.Count == 1)
        {
            rateeId = session.Participants[0].StudentId;
        }
        else
        {
            throw new AppException(400, "Birden çok katılımcılı oturumda puanlanacak öğrenciyi (rateeId) belirtin.");
        }

        if (await db.Ratings.AnyAsync(x => x.SessionId == sessionId && x.RaterId == raterId && x.RateeId == rateeId, ct))
            throw AppException.Conflict("Bu oturumda bu kişiyi zaten puanladınız.");

        var rating = new Rating
        {
            SessionId = sessionId,
            RaterId = raterId,
            RateeId = rateeId,
            Score = request.Score,
            Comment = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim()
        };
        db.Ratings.Add(rating);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Aynı anda iki istek: benzersiz indeks ikinciyi reddeder
            throw AppException.Conflict("Bu oturumda bu kişiyi zaten puanladınız.");
        }

        if (isStudent)
            await RefreshVolunteerRatingAsync(rateeId, ct);

        return new RatingDto(rating.Id, sessionId, raterId, rateeId, rating.Score, rating.Comment, rating.CreatedAt);
    }

    public async Task<IReadOnlyList<PendingRatingDto>> GetPendingAsync(Guid userId, CancellationToken ct)
    {
        var since = DateTime.UtcNow - RatingWindow;

        // Öğrenci: katıldığı ve eğitmeni henüz puanlamadığı oturumlar
        var asStudent = await db.Sessions.AsNoTracking()
            .Where(s => s.Status == SessionStatus.Completed && s.EndsAt >= since
                        && s.Participants.Any(p => p.StudentId == userId)
                        && !db.Ratings.Any(r => r.SessionId == s.Id && r.RaterId == userId))
            .Select(s => new PendingRatingDto(s.Id, s.Type, s.Title, s.EndsAt, s.VolunteerId, s.Volunteer.FullName))
            .ToListAsync(ct);

        // Eğitmen: birebir oturumlarda (anlık soru, özel ders) puanlamadığı öğrenciler.
        // Açık derslerde öğrenci puanlamak isteğe bağlıdır ve listelenmez.
        var asVolunteer = await db.SessionParticipants.AsNoTracking()
            .Where(p => p.Session.VolunteerId == userId && p.Session.Status == SessionStatus.Completed
                        && p.Session.EndsAt >= since && p.Session.Type != SessionType.OpenLesson
                        && !db.Ratings.Any(r => r.SessionId == p.SessionId && r.RaterId == userId && r.RateeId == p.StudentId))
            .Select(p => new PendingRatingDto(p.SessionId, p.Session.Type, p.Session.Title, p.Session.EndsAt, p.StudentId, p.Student.FullName))
            .ToListAsync(ct);

        return asStudent.Concat(asVolunteer).OrderByDescending(x => x.EndedAt).ToList();
    }

    public async Task<PagedResult<VolunteerReviewDto>> GetVolunteerReviewsAsync(Guid volunteerId, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 50);

        var query = db.Ratings.AsNoTracking().Where(r => r.RateeId == volunteerId && r.Session.VolunteerId == volunteerId);
        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(r => r.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(r => new { r.Score, r.Comment, r.Rater.FullName, r.Session.Type, r.CreatedAt })
            .ToListAsync(ct);

        var items = rows.Select(r => new VolunteerReviewDto(
            r.Score, r.Comment, r.FullName.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "", r.Type, r.CreatedAt)).ToList();
        return new PagedResult<VolunteerReviewDto>(items, page, pageSize, total);
    }

    /// <summary>Eğitmenin ortalama puanını tablodan yeniden hesaplar (eşleştirme sıralaması bunu kullanır).</summary>
    private async Task RefreshVolunteerRatingAsync(Guid volunteerId, CancellationToken ct)
    {
        var received = db.Ratings.Where(r => r.RateeId == volunteerId && r.Session.VolunteerId == volunteerId);
        var count = await received.CountAsync(ct);
        var avg = count == 0 ? 0 : Math.Round(await received.AverageAsync(r => (double)r.Score, ct), 2);

        // ExecuteUpdate: presence değişiklikleriyle RowVersion çakışmasına girmez
        await db.VolunteerProfiles.Where(v => v.UserId == volunteerId)
            .ExecuteUpdateAsync(s => s.SetProperty(v => v.RatingAverage, avg)
                                      .SetProperty(v => v.RatingCount, count), ct);
    }
}

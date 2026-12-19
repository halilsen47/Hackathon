using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Complaints;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Domain;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Complaints;

/// <summary>
/// Şikâyetler: herkes karşılaştığı kullanıcıyı bildirebilir; admin inceler ve
/// kapatır (işlem yok / gönüllüyü askıya al / kullanıcıyı yasakla) ya da reddeder.
/// </summary>
public class ComplaintService(AppDbContext db, INotifier notifier) : IComplaintService
{
    public const int MaxPerDay = 5;

    public async Task<MyComplaintDto> CreateAsync(Guid reporterId, CreateComplaintRequest request, CancellationToken ct)
    {
        var errors = new ValidationErrors();
        if (!ComplaintReasons.All.Contains(request.Reason))
            errors.Add(nameof(request.Reason), "Geçersiz neden. Geçerli değerler: " + string.Join(", ", ComplaintReasons.All));
        if (request.ReportedUserId == reporterId)
            errors.Add(nameof(request.ReportedUserId), "Kendinizi şikâyet edemezsiniz.");
        errors.ThrowIfAny();

        if (!await db.Users.AnyAsync(u => u.Id == request.ReportedUserId, ct))
            throw AppException.NotFound("Kullanıcı");

        if (request.SessionId is { } sessionId)
        {
            // İki taraf da oturumda olmalı (eğitmen veya katılımcı)
            var session = await db.Sessions.AsNoTracking().Where(s => s.Id == sessionId)
                .Select(s => new { s.VolunteerId, Students = s.Participants.Select(p => p.StudentId).ToList() })
                .FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("Oturum");
            var members = session.Students.Append(session.VolunteerId).ToList();
            if (!members.Contains(reporterId) || !members.Contains(request.ReportedUserId))
                throw new AppException(400, "Doğrulama hatası", "Bu oturumda iki taraf birlikte yer almıyor.");
        }
        else if (!await HaveMetAsync(reporterId, request.ReportedUserId, ct))
        {
            throw new AppException(400, "Doğrulama hatası",
                "Yalnızca birlikte oturumda bulunduğunuz veya özel ders isteği/bağış ile karşılaştığınız kullanıcıyı şikâyet edebilirsiniz.");
        }

        var since = DateTime.UtcNow.AddDays(-1);
        if (await db.Complaints.CountAsync(c => c.ReporterId == reporterId && c.CreatedAt >= since, ct) >= MaxPerDay)
            throw new AppException(429, $"Günde en fazla {MaxPerDay} şikâyet gönderebilirsiniz.");
        if (await db.Complaints.AnyAsync(c => c.ReporterId == reporterId && c.ReportedUserId == request.ReportedUserId
                && c.SessionId == request.SessionId
                && (c.Status == ComplaintStatus.Open || c.Status == ComplaintStatus.UnderReview), ct))
            throw AppException.Conflict("Bu kullanıcı için incelenen bir şikâyetiniz zaten var.");

        var complaint = new Complaint
        {
            ReporterId = reporterId,
            ReportedUserId = request.ReportedUserId,
            SessionId = request.SessionId,
            Reason = request.Reason,
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim()
        };
        db.Complaints.Add(complaint);
        await db.SaveChangesAsync(ct);
        return await MineQuery(reporterId, q => q.Where(c => c.Id == complaint.Id)).FirstAsync(ct);
    }

    public async Task<IReadOnlyList<MyComplaintDto>> GetMineAsync(Guid reporterId, CancellationToken ct) =>
        await MineQuery(reporterId, q => q.OrderByDescending(c => c.CreatedAt).Take(50)).ToListAsync(ct);

    public async Task<PagedResult<AdminComplaintDto>> ListAsync(ComplaintStatus? status, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 50);
        var q = db.Complaints.AsNoTracking();
        if (status is { } st) q = q.Where(c => c.Status == st);
        var total = await q.CountAsync(ct);
        var ids = await q.OrderBy(c => c.Status == ComplaintStatus.Open || c.Status == ComplaintStatus.UnderReview ? 0 : 1)
            .ThenByDescending(c => c.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).Select(c => c.Id).ToListAsync(ct);
        var items = new List<AdminComplaintDto>();
        foreach (var id in ids) items.Add(await LoadAsync(id, ct));
        return new PagedResult<AdminComplaintDto>(items, page, pageSize, total);
    }

    public Task<AdminComplaintDto> GetAsync(Guid id, CancellationToken ct) => LoadAsync(id, ct);

    public async Task<AdminComplaintDto> StartReviewAsync(Guid id, Guid adminId, CancellationToken ct)
    {
        var c = await FindAsync(id, ct);
        if (c.Status != ComplaintStatus.Open)
            throw AppException.Conflict($"Şikâyet '{c.Status}' durumunda; incelemeye alınamaz.");
        c.Status = ComplaintStatus.UnderReview;
        await db.SaveChangesAsync(ct);
        return await LoadAsync(id, ct);
    }

    public async Task<AdminComplaintDto> ResolveAsync(Guid id, Guid adminId, ResolveComplaintRequest request, CancellationToken ct)
    {
        var c = await FindAsync(id, ct);
        EnsureOpen(c);
        var presenceChanged = false;

        switch (request.Action)
        {
            case ComplaintAction.SuspendVolunteer:
            {
                var v = await db.VolunteerProfiles.FirstOrDefaultAsync(x => x.UserId == c.ReportedUserId, ct)
                        ?? throw AppException.Conflict("Şikâyet edilen kullanıcı gönüllü değil; askıya alınamaz.");
                if (v.ApprovalStatus == VolunteerApprovalStatus.Approved)
                {
                    v.ApprovalStatus = VolunteerApprovalStatus.Suspended;
                    v.ReviewedAt = DateTime.UtcNow;
                    v.ReviewedById = adminId;
                    v.ReviewNote = $"Şikâyet sonucu askıya alındı. {request.Note}".Trim();
                    presenceChanged = v.Presence != PresenceStatus.Offline;
                    v.Presence = PresenceStatus.Offline;
                }
                break;
            }
            case ComplaintAction.BanUser:
            {
                var user = await db.Users.FirstAsync(u => u.Id == c.ReportedUserId, ct);
                if (await IsAdminAsync(user.Id, ct))
                    throw AppException.Conflict("Admin kullanıcı yasaklanamaz.");
                user.IsBanned = true;
                var v = await db.VolunteerProfiles.FirstOrDefaultAsync(x => x.UserId == user.Id, ct);
                if (v is not null && v.Presence != PresenceStatus.Offline)
                {
                    v.Presence = PresenceStatus.Offline;
                    presenceChanged = true;
                }
                break;
            }
            case ComplaintAction.None:
                break;
            default:
                throw new AppException(400, "Geçersiz işlem.");
        }

        Close(c, adminId, ComplaintStatus.Resolved, request.Note);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw AppException.Conflict("Gönüllünün durumu bu sırada değişti; tekrar deneyin.");
        }
        if (presenceChanged) await notifier.PresenceChangedAsync(c.ReportedUserId, PresenceStatus.Offline);
        return await LoadAsync(id, ct);
    }

    public async Task<AdminComplaintDto> DismissAsync(Guid id, Guid adminId, string? note, CancellationToken ct)
    {
        var c = await FindAsync(id, ct);
        EnsureOpen(c);
        Close(c, adminId, ComplaintStatus.Dismissed, note);
        await db.SaveChangesAsync(ct);
        return await LoadAsync(id, ct);
    }

    public async Task<ComplaintUserDto> UnbanAsync(Guid userId, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct) ?? throw AppException.NotFound("Kullanıcı");
        if (!user.IsBanned) throw AppException.Conflict("Kullanıcı yasaklı değil.");
        user.IsBanned = false;
        await db.SaveChangesAsync(ct);
        return await UserAsync(userId, ct);
    }

    // ---------------------------------------------------------------- Yardımcılar

    /// <summary>İki kullanıcı daha önce bir oturumda, özel ders isteğinde veya bağışta karşılaştı mı.</summary>
    private async Task<bool> HaveMetAsync(Guid a, Guid b, CancellationToken ct) =>
        await db.Sessions.AnyAsync(s =>
            (s.VolunteerId == a && s.Participants.Any(p => p.StudentId == b)) ||
            (s.VolunteerId == b && s.Participants.Any(p => p.StudentId == a)), ct)
        || await db.PrivateRequests.AnyAsync(r =>
            (r.StudentId == a && r.VolunteerId == b) || (r.StudentId == b && r.VolunteerId == a), ct)
        || await db.DonationPledges.AnyAsync(p =>
            (p.DonorId == a && p.Need.StudentId == b) || (p.DonorId == b && p.Need.StudentId == a), ct);

    private IQueryable<MyComplaintDto> MineQuery(Guid reporterId, Func<IQueryable<Complaint>, IQueryable<Complaint>> shape) =>
        shape(db.Complaints.AsNoTracking().Where(c => c.ReporterId == reporterId))
            .Select(c => new MyComplaintDto(c.Id, c.ReportedUser.FullName, c.SessionId, c.Reason, c.Description,
                c.Status, c.CreatedAt, c.ResolvedAt));

    private async Task<Complaint> FindAsync(Guid id, CancellationToken ct) =>
        await db.Complaints.FirstOrDefaultAsync(c => c.Id == id, ct) ?? throw AppException.NotFound("Şikâyet");

    private static void EnsureOpen(Complaint c)
    {
        if (c.Status is not (ComplaintStatus.Open or ComplaintStatus.UnderReview))
            throw AppException.Conflict($"Şikâyet zaten '{c.Status}' durumunda.");
    }

    private static void Close(Complaint c, Guid adminId, ComplaintStatus status, string? note)
    {
        c.Status = status;
        c.ResolvedById = adminId;
        c.ResolvedAt = DateTime.UtcNow;
        c.AdminNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
    }

    private async Task<bool> IsAdminAsync(Guid userId, CancellationToken ct) =>
        await db.UserRoles.AnyAsync(ur => ur.UserId == userId
            && db.Roles.Any(r => r.Id == ur.RoleId && r.Name == Roles.Admin), ct);

    private async Task<AdminComplaintDto> LoadAsync(Guid id, CancellationToken ct)
    {
        var c = await db.Complaints.AsNoTracking().Where(x => x.Id == id)
            .Select(x => new
            {
                x.Id, x.ReporterId, x.ReportedUserId, x.SessionId,
                SessionTitle = x.Session != null ? x.Session.Title : null,
                SessionType = x.Session != null ? (SessionType?)x.Session.Type : null,
                x.Reason, x.Description, x.Status, x.AdminNote, x.CreatedAt, x.ResolvedAt
            }).FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("Şikâyet");
        return new AdminComplaintDto(c.Id, await UserAsync(c.ReporterId, ct), await UserAsync(c.ReportedUserId, ct),
            c.SessionId, c.SessionTitle, c.SessionType, c.Reason, c.Description, c.Status, c.AdminNote, c.CreatedAt, c.ResolvedAt);
    }

    private async Task<ComplaintUserDto> UserAsync(Guid userId, CancellationToken ct)
    {
        var u = await db.Users.AsNoTracking().Where(x => x.Id == userId)
            .Select(x => new
            {
                x.Id, x.FullName, x.Email, x.IsBanned,
                Roles = db.UserRoles.Where(ur => ur.UserId == x.Id)
                    .Join(db.Roles, ur => ur.RoleId, r => r.Id, (ur, r) => r.Name!).ToList(),
                Complaints = db.Complaints.Count(c => c.ReportedUserId == x.Id),
                VolunteerStatus = x.VolunteerProfile != null ? (VolunteerApprovalStatus?)x.VolunteerProfile.ApprovalStatus : null
            }).FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("Kullanıcı");
        return new ComplaintUserDto(u.Id, u.FullName, u.Email ?? "", u.Roles, u.IsBanned, u.Complaints, u.VolunteerStatus);
    }
}

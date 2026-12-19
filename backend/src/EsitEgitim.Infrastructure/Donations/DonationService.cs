using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Donations;
using EsitEgitim.Core.Application.Notifications;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using EsitEgitim.Infrastructure.Questions;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Donations;

/// <summary>
/// Bağış eşleştirme: öğrenci eğitim ihtiyacını (kitap, kırtasiye, cihaz...) ilan eder, bağışçı taahhüt verir,
/// öğrenci teslim aldığını onaylar. Platform para veya adres almaz; yalnızca kayıt ve eşleştirme tutar.
/// Öğrencinin gizliliği: ilanlarda yalnızca adı, kademe/sınıfı ve şehri görünür.
/// </summary>
public class DonationService(AppDbContext db, INotifier notifier, QuestionLocks locks) : IDonationService
{
    public const int MaxOpenNeedsPerStudent = 3;
    public const int MaxActivePledgesPerDonor = 20;

    private static readonly DonationNeedStatus[] Active = [DonationNeedStatus.Open, DonationNeedStatus.PartiallyMet];

    public async Task<NeedDto> CreateNeedAsync(Guid studentId, CreateNeedRequest request, CancellationToken ct)
    {
        if (!Enum.IsDefined(request.Category))
            throw new AppException(400, "Doğrulama hatası", "Geçersiz kategori.");
        if (await db.DonationNeeds.CountAsync(n => n.StudentId == studentId && Active.Contains(n.Status), ct) >= MaxOpenNeedsPerStudent)
            throw AppException.Conflict($"Aynı anda en fazla {MaxOpenNeedsPerStudent} açık ihtiyaç ilanınız olabilir.");

        var need = new DonationNeed
        {
            StudentId = studentId,
            Title = request.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            Category = request.Category,
            Quantity = request.Quantity
        };
        db.DonationNeeds.Add(need);
        await db.SaveChangesAsync(ct);
        return await LoadAsync(need.Id, studentId, isAdmin: false, ct);
    }

    public async Task<PagedResult<NeedDto>> SearchAsync(NeedQuery query, Guid userId, CancellationToken ct)
    {
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 50);
        var q = db.DonationNeeds.AsNoTracking().Where(n => Active.Contains(n.Status) && !n.Student.IsBanned);
        if (query.Category is { } c) q = q.Where(n => n.Category == c);
        if (query.Level is { } l) q = q.Where(n => n.Student.StudentProfile!.Level == l);
        if (!string.IsNullOrWhiteSpace(query.City)) q = q.Where(n => n.Student.StudentProfile!.City == query.City);

        var total = await q.CountAsync(ct);
        var ids = await q.OrderBy(n => n.Status).ThenByDescending(n => n.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).Select(n => n.Id).ToListAsync(ct);
        var items = new List<NeedDto>();
        foreach (var id in ids) items.Add(await LoadAsync(id, userId, isAdmin: false, ct));
        return new PagedResult<NeedDto>(items, page, pageSize, total);
    }

    public Task<NeedDto> GetAsync(Guid needId, Guid userId, bool isAdmin, CancellationToken ct) => LoadAsync(needId, userId, isAdmin, ct);

    public async Task<IReadOnlyList<NeedDto>> GetMyNeedsAsync(Guid studentId, CancellationToken ct)
    {
        var ids = await db.DonationNeeds.AsNoTracking().Where(n => n.StudentId == studentId)
            .OrderByDescending(n => n.CreatedAt).Take(50).Select(n => n.Id).ToListAsync(ct);
        var list = new List<NeedDto>();
        foreach (var id in ids) list.Add(await LoadAsync(id, studentId, isAdmin: false, ct));
        return list;
    }

    public async Task<NeedDto> CloseNeedAsync(Guid needId, Guid userId, bool isAdmin, CancellationToken ct)
    {
        using (await locks.AcquireAsync(needId, ct))
        {
            db.ChangeTracker.Clear();
            var need = await db.DonationNeeds.FirstOrDefaultAsync(n => n.Id == needId && (isAdmin || n.StudentId == userId), ct)
                       ?? throw AppException.NotFound("İhtiyaç");
            if (need.Status == DonationNeedStatus.Closed)
                throw AppException.Conflict("İlan zaten kapalı.");
            need.Status = DonationNeedStatus.Closed;
            await db.SaveChangesAsync(ct);
        }
        return await LoadAsync(needId, userId, isAdmin, ct);
    }

    public async Task<PledgeDto> PledgeAsync(Guid needId, Guid donorId, CreatePledgeRequest request, CancellationToken ct)
    {
        Guid pledgeId, studentId;
        using (await locks.AcquireAsync(needId, ct))
        {
            db.ChangeTracker.Clear();
            var need = await db.DonationNeeds.Include(n => n.Pledges)
                           .FirstOrDefaultAsync(n => n.Id == needId && !n.Student.IsBanned, ct)
                       ?? throw AppException.NotFound("İhtiyaç");
            if (!Active.Contains(need.Status))
                throw AppException.Conflict("Bu ihtiyaç artık bağışa açık değil.");
            if (need.StudentId == donorId)
                throw AppException.Conflict("Kendi ilanınıza bağış yapamazsınız.");
            var remaining = need.Quantity - Pledged(need);
            if (request.Quantity > remaining)
                throw AppException.Conflict($"Bu ihtiyaç için en fazla {remaining} adet taahhüt verilebilir.");
            if (await db.DonationPledges.CountAsync(p => p.DonorId == donorId && p.Status == PledgeStatus.Pledged, ct) >= MaxActivePledgesPerDonor)
                throw AppException.Conflict($"Teslim edilmemiş en fazla {MaxActivePledgesPerDonor} taahhüdünüz olabilir.");

            var pledge = new DonationPledge
            {
                NeedId = needId,
                DonorId = donorId,
                Quantity = request.Quantity,
                Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim()
            };
            need.Pledges.Add(pledge);
            Recalculate(need);
            await db.SaveChangesAsync(ct);
            pledgeId = pledge.Id;
            studentId = need.StudentId;
        }
        await NotifyStudentAsync(needId, studentId, ct);
        return await LoadPledgeAsync(pledgeId, ct);
    }

    public async Task<IReadOnlyList<PledgeDto>> GetMyPledgesAsync(Guid donorId, CancellationToken ct) =>
        (await PledgeQuery(db.DonationPledges.AsNoTracking().Where(p => p.DonorId == donorId)
            .OrderByDescending(p => p.CreatedAt).Take(100)).ToListAsync(ct)).Select(FirstNameOnly).ToList();

    public async Task<PledgeDto> CancelPledgeAsync(Guid pledgeId, Guid donorId, CancellationToken ct)
    {
        var needId = await db.DonationPledges.Where(p => p.Id == pledgeId && p.DonorId == donorId)
            .Select(p => (Guid?)p.NeedId).FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("Taahhüt");
        Guid studentId;
        using (await locks.AcquireAsync(needId, ct))
        {
            db.ChangeTracker.Clear();
            var need = await db.DonationNeeds.Include(n => n.Pledges).FirstAsync(n => n.Id == needId, ct);
            var pledge = need.Pledges.First(p => p.Id == pledgeId);
            if (pledge.Status != PledgeStatus.Pledged)
                throw AppException.Conflict($"Taahhüt '{pledge.Status}' durumunda; iptal edilemez.");
            pledge.Status = PledgeStatus.Cancelled;
            Recalculate(need);
            await db.SaveChangesAsync(ct);
            studentId = need.StudentId;
        }
        await NotifyStudentAsync(needId, studentId, ct);
        return await LoadPledgeAsync(pledgeId, ct);
    }

    public async Task<PledgeDto> ConfirmDeliveryAsync(Guid pledgeId, Guid studentId, CancellationToken ct)
    {
        var needId = await db.DonationPledges.Where(p => p.Id == pledgeId && p.Need.StudentId == studentId)
            .Select(p => (Guid?)p.NeedId).FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("Taahhüt");
        using (await locks.AcquireAsync(needId, ct))
        {
            db.ChangeTracker.Clear();
            var need = await db.DonationNeeds.Include(n => n.Pledges).FirstAsync(n => n.Id == needId, ct);
            var pledge = need.Pledges.First(p => p.Id == pledgeId);
            if (pledge.Status != PledgeStatus.Pledged)
                throw AppException.Conflict($"Taahhüt '{pledge.Status}' durumunda.");
            pledge.Status = PledgeStatus.Delivered;
            Recalculate(need);
            await db.SaveChangesAsync(ct);
        }
        return await LoadPledgeAsync(pledgeId, ct);
    }

    // ---------------------------------------------------------------- Yardımcılar

    private static int Pledged(DonationNeed need) => need.Pledges.Where(p => p.Status != PledgeStatus.Cancelled).Sum(p => p.Quantity);

    /// <summary>Kapatılmamış ilanın durumu taahhütlere göre güncellenir.</summary>
    private static void Recalculate(DonationNeed need)
    {
        if (need.Status == DonationNeedStatus.Closed) return;
        var pledged = Pledged(need);
        need.Status = pledged == 0 ? DonationNeedStatus.Open
            : pledged >= need.Quantity ? DonationNeedStatus.Met
            : DonationNeedStatus.PartiallyMet;
    }

    private async Task NotifyStudentAsync(Guid needId, Guid studentId, CancellationToken ct) =>
        await notifier.DonationUpdatedAsync(studentId, await LoadAsync(needId, studentId, isAdmin: false, ct));

    private static IQueryable<PledgeDto> PledgeQuery(IQueryable<DonationPledge> q) =>
        q.Select(p => new PledgeDto(p.Id, p.NeedId, p.Need.Title, p.Donor.FullName, p.Quantity, p.Note, p.Status, p.CreatedAt));

    private async Task<PledgeDto> LoadPledgeAsync(Guid pledgeId, CancellationToken ct) =>
        FirstNameOnly(await PledgeQuery(db.DonationPledges.AsNoTracking().Where(p => p.Id == pledgeId)).FirstAsync(ct));

    private static PledgeDto FirstNameOnly(PledgeDto p) => p with { DonorFirstName = FirstName(p.DonorFirstName) };

    private static string FirstName(string fullName) =>
        fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";

    private async Task<NeedDto> LoadAsync(Guid needId, Guid userId, bool isAdmin, CancellationToken ct)
    {
        var n = await db.DonationNeeds.AsNoTracking().Where(x => x.Id == needId)
            .Select(x => new
            {
                x.Id, x.Title, x.Description, x.Category, x.Quantity, x.Status, x.StudentId, x.CreatedAt,
                StudentName = x.Student.FullName,
                Level = x.Student.StudentProfile != null ? (EducationLevel?)x.Student.StudentProfile.Level : null,
                Grade = x.Student.StudentProfile != null ? (int?)x.Student.StudentProfile.Grade : null,
                City = x.Student.StudentProfile != null ? x.Student.StudentProfile.City : null
            }).FirstOrDefaultAsync(ct) ?? throw AppException.NotFound("İhtiyaç");

        var pledges = await PledgeQuery(db.DonationPledges.AsNoTracking().Where(p => p.NeedId == needId)
            .OrderBy(p => p.CreatedAt)).ToListAsync(ct);
        var donorIds = await db.DonationPledges.AsNoTracking().Where(p => p.NeedId == needId)
            .Select(p => new { p.Id, p.DonorId }).ToDictionaryAsync(p => p.Id, p => p.DonorId, ct);

        var isOwner = n.StudentId == userId;
        // Sahibi ve admin tüm taahhütleri, diğerleri yalnızca kendi taahhütlerini görür
        var visible = pledges.Where(p => isOwner || isAdmin || donorIds[p.Id] == userId).Select(FirstNameOnly).ToList();

        return new NeedDto(n.Id, n.Title, n.Description, n.Category, n.Quantity,
            pledges.Where(p => p.Status != PledgeStatus.Cancelled).Sum(p => p.Quantity),
            pledges.Where(p => p.Status == PledgeStatus.Delivered).Sum(p => p.Quantity),
            n.Status, FirstName(n.StudentName), n.Level, n.Grade, n.City, n.CreatedAt, isOwner, visible);
    }
}

using EsitEgitim.Core.Application.Admin;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Services;

public class VolunteerReviewService(AppDbContext db) : IVolunteerReviewService
{
    private const int MaxPageSize = 100;

    public async Task<PagedResult<VolunteerProfileDto>> ListAsync(
        VolunteerApprovalStatus? status, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, MaxPageSize);

        var q = db.VolunteerProfiles.AsNoTracking();
        if (status is not null) q = q.Where(v => v.ApprovalStatus == status);

        var total = await q.CountAsync(ct);
        // Bekleyenler en eski başvurudan başlayarak listelenir.
        var items = await q.OrderBy(v => v.User.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .WithDetails()
            .ToListAsync(ct);

        return new PagedResult<VolunteerProfileDto>(items.Select(v => v.ToProfileDto()).ToList(), page, pageSize, total);
    }

    public async Task<VolunteerProfileDto> GetAsync(Guid volunteerId, CancellationToken ct) =>
        (await LoadAsync(volunteerId, ct)).ToProfileDto();

    public Task<VolunteerProfileDto> ApproveAsync(Guid volunteerId, Guid adminId, string? note, CancellationToken ct) =>
        TransitionAsync(volunteerId, adminId, note, VolunteerApprovalStatus.Approved,
            [VolunteerApprovalStatus.Pending, VolunteerApprovalStatus.Rejected, VolunteerApprovalStatus.Suspended], ct);

    public Task<VolunteerProfileDto> RejectAsync(Guid volunteerId, Guid adminId, string? note, CancellationToken ct) =>
        TransitionAsync(volunteerId, adminId, note, VolunteerApprovalStatus.Rejected,
            [VolunteerApprovalStatus.Pending], ct);

    public Task<VolunteerProfileDto> SuspendAsync(Guid volunteerId, Guid adminId, string? note, CancellationToken ct) =>
        TransitionAsync(volunteerId, adminId, note, VolunteerApprovalStatus.Suspended,
            [VolunteerApprovalStatus.Approved], ct);

    private async Task<VolunteerProfileDto> TransitionAsync(
        Guid volunteerId, Guid adminId, string? note,
        VolunteerApprovalStatus target, VolunteerApprovalStatus[] allowedFrom, CancellationToken ct)
    {
        var profile = await LoadAsync(volunteerId, ct);

        if (!allowedFrom.Contains(profile.ApprovalStatus))
            throw AppException.Conflict(
                $"Gönüllü şu an '{profile.ApprovalStatus}' durumunda; '{target}' durumuna geçirilemez.");

        profile.ApprovalStatus = target;
        profile.ReviewedAt = DateTime.UtcNow;
        profile.ReviewedById = adminId;
        profile.ReviewNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();

        // Onaylı olmayan gönüllü kuyruktan düşer.
        if (target != VolunteerApprovalStatus.Approved)
            profile.Presence = PresenceStatus.Offline;

        // RowVersion sayesinde aynı anda yapılan iki karar çakışırsa 409 döner.
        await db.SaveChangesAsync(ct);
        return profile.ToProfileDto();
    }

    private async Task<VolunteerProfile> LoadAsync(Guid volunteerId, CancellationToken ct) =>
        await db.VolunteerProfiles.WithDetails().FirstOrDefaultAsync(v => v.UserId == volunteerId, ct)
        ?? throw AppException.NotFound("Gönüllü");
}

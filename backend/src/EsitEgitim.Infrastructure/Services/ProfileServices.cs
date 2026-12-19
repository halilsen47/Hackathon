using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Students;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Services;

public class StudentService(AppDbContext db) : IStudentService
{
    public async Task<StudentProfileDto> GetMineAsync(Guid userId, CancellationToken ct) =>
        (await LoadAsync(userId, ct)).ToDto();

    public async Task<StudentProfileDto> UpdateMineAsync(Guid userId, UpdateStudentProfileRequest r, CancellationToken ct)
    {
        var errors = new ValidationErrors();
        ProfileRules.ValidateGrade(r.Level, r.Grade, errors);
        errors.ThrowIfAny();

        var profile = await LoadAsync(userId, ct);
        profile.Level = r.Level;
        profile.Grade = r.Grade;
        profile.City = r.City?.Trim();
        profile.Interests = r.Interests?.Trim();
        profile.NeedsCaptions = r.NeedsCaptions;
        await db.SaveChangesAsync(ct);
        return profile.ToDto();
    }

    private async Task<Core.Domain.Entities.StudentProfile> LoadAsync(Guid userId, CancellationToken ct) =>
        await db.StudentProfiles.Include(s => s.User).FirstOrDefaultAsync(s => s.UserId == userId, ct)
        ?? throw AppException.NotFound("Öğrenci profili");
}

public class VolunteerService(AppDbContext db, ProfileRules rules) : IVolunteerService
{
    private const int MaxPageSize = 50;

    public async Task<VolunteerProfileDto> GetMineAsync(Guid userId, CancellationToken ct) =>
        (await LoadAsync(userId, ct)).ToProfileDto();

    /// <summary>
    /// Profil güncellenir; yetkinlik ve müsaitlik listeleri tamamen yenisiyle
    /// değiştirilir. Onay durumu korunur.
    /// </summary>
    public async Task<VolunteerProfileDto> UpdateMineAsync(Guid userId, UpdateVolunteerProfileRequest r, CancellationToken ct)
    {
        var errors = new ValidationErrors();
        var expertises = await rules.BuildExpertisesAsync(r.Expertises, errors, ct);
        var slots = ProfileRules.BuildSlots(r.Availability, errors);
        errors.ThrowIfAny();

        var profile = await LoadAsync(userId, ct);
        profile.University = r.University?.Trim();
        profile.Department = r.Department.Trim();
        profile.Occupation = r.Occupation?.Trim();
        profile.Bio = r.Bio?.Trim();

        db.VolunteerExpertises.RemoveRange(profile.Expertises);
        db.AvailabilitySlots.RemoveRange(profile.AvailabilitySlots);
        profile.Expertises = expertises;
        profile.AvailabilitySlots = slots;

        await db.SaveChangesAsync(ct);
        return (await LoadAsync(userId, ct)).ToProfileDto();
    }

    public async Task<PagedResult<VolunteerPublicDto>> SearchAsync(VolunteerSearchQuery query, CancellationToken ct)
    {
        var page = Math.Max(1, query.Page);
        var size = Math.Clamp(query.PageSize, 1, MaxPageSize);

        var q = db.VolunteerProfiles.AsNoTracking()
            .Where(v => v.ApprovalStatus == VolunteerApprovalStatus.Approved && !v.User.IsBanned);

        if (query.Level is not null || !string.IsNullOrWhiteSpace(query.Subject))
        {
            var subject = query.Subject?.Trim();
            q = q.Where(v => v.Expertises.Any(e => e.Kind == ExpertiseKind.Curriculum
                && (query.Level == null || e.Level == query.Level)
                && (subject == null || e.Subject == subject)));
        }
        if (!string.IsNullOrWhiteSpace(query.MentorshipField))
        {
            var field = query.MentorshipField.Trim();
            q = q.Where(v => v.Expertises.Any(e => e.Kind == ExpertiseKind.Mentorship
                && e.MentorshipField!.Contains(field)));
        }
        if (query.OnlyAvailable)
            q = q.Where(v => v.Presence == PresenceStatus.Available);

        var total = await q.CountAsync(ct);
        var items = await q
            .OrderByDescending(v => v.Presence == PresenceStatus.Available)
            .ThenByDescending(v => v.RatingAverage)
            .ThenBy(v => v.User.FullName)
            .Skip((page - 1) * size).Take(size)
            .WithDetails()
            .ToListAsync(ct);

        return new PagedResult<VolunteerPublicDto>(items.Select(v => v.ToPublicDto()).ToList(), page, size, total);
    }

    public async Task<VolunteerPublicDto> GetPublicAsync(Guid volunteerId, CancellationToken ct)
    {
        var v = await db.VolunteerProfiles.AsNoTracking().WithDetails()
            .FirstOrDefaultAsync(v => v.UserId == volunteerId
                && v.ApprovalStatus == VolunteerApprovalStatus.Approved && !v.User.IsBanned, ct)
            ?? throw AppException.NotFound("Gönüllü");
        return v.ToPublicDto();
    }

    private async Task<Core.Domain.Entities.VolunteerProfile> LoadAsync(Guid userId, CancellationToken ct) =>
        await db.VolunteerProfiles.WithDetails().FirstOrDefaultAsync(v => v.UserId == userId, ct)
        ?? throw AppException.NotFound("Gönüllü profili");
}

using EsitEgitim.Core.Application.Auth;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Domain;
using EsitEgitim.Core.Domain.Entities;
using EsitEgitim.Core.Domain.Enums;
using EsitEgitim.Infrastructure.Auth;
using EsitEgitim.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace EsitEgitim.Infrastructure.Services;

public class AuthService(
    AppDbContext db,
    UserManager<AppUser> users,
    JwtTokenService tokens,
    ProfileRules rules) : IAuthService
{
    public async Task<AuthResponse> RegisterStudentAsync(RegisterStudentRequest r, CancellationToken ct)
    {
        var errors = new ValidationErrors();
        ProfileRules.ValidateGrade(r.Level, r.Grade, errors);
        errors.ThrowIfAny();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await CreateUserAsync(r.FullName, r.Email, r.Password, Roles.Student);
        db.StudentProfiles.Add(new StudentProfile
        {
            UserId = user.Id,
            Level = r.Level,
            Grade = r.Grade,
            City = r.City?.Trim(),
            Interests = r.Interests?.Trim(),
            NeedsCaptions = r.NeedsCaptions
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return await IssueAsync(user, ct);
    }

    public async Task<AuthResponse> RegisterVolunteerAsync(RegisterVolunteerRequest r, CancellationToken ct)
    {
        var errors = new ValidationErrors();
        var expertises = await rules.BuildExpertisesAsync(r.Expertises, errors, ct);
        var slots = ProfileRules.BuildSlots(r.Availability, errors);
        errors.ThrowIfAny();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var user = await CreateUserAsync(r.FullName, r.Email, r.Password, Roles.Volunteer);
        db.VolunteerProfiles.Add(new VolunteerProfile
        {
            UserId = user.Id,
            University = r.University?.Trim(),
            Department = r.Department.Trim(),
            Occupation = r.Occupation?.Trim(),
            Bio = r.Bio?.Trim(),
            ApprovalStatus = VolunteerApprovalStatus.Pending,
            Presence = PresenceStatus.Offline,
            Expertises = expertises,
            AvailabilitySlots = slots
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return await IssueAsync(user, ct);
    }

    public async Task<AuthResponse> RegisterDonorAsync(RegisterDonorRequest r, CancellationToken ct)
    {
        var user = await CreateUserAsync(r.FullName, r.Email, r.Password, Roles.Donor);
        return await IssueAsync(user, ct);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest r, CancellationToken ct)
    {
        const string invalid = "E-posta veya şifre hatalı.";
        var user = await users.FindByEmailAsync(r.Email.Trim());
        if (user is null)
            throw AppException.Unauthorized(invalid);

        if (await users.IsLockedOutAsync(user))
            throw new AppException(423, "Çok sayıda hatalı deneme nedeniyle hesap geçici olarak kilitlendi. Birkaç dakika sonra tekrar deneyin.");

        if (!await users.CheckPasswordAsync(user, r.Password))
        {
            await users.AccessFailedAsync(user);
            throw AppException.Unauthorized(invalid);
        }
        await users.ResetAccessFailedCountAsync(user);

        if (user.IsBanned)
            throw AppException.Forbidden("Bu hesap moderasyon kararıyla sistemden çıkarılmıştır.");

        return await IssueAsync(user, ct);
    }

    public async Task<CurrentUserDto> GetCurrentUserAsync(Guid userId, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId.ToString())
            ?? throw AppException.NotFound("Kullanıcı");
        return await ToCurrentUserAsync(user, ct);
    }

    private async Task<AppUser> CreateUserAsync(string fullName, string email, string password, string role)
    {
        email = email.Trim();
        if (await users.FindByEmailAsync(email) is not null)
            throw AppException.Conflict("Bu e-posta adresi ile kayıtlı bir hesap zaten var.");

        var user = new AppUser { UserName = email, Email = email, FullName = fullName.Trim() };
        var created = await users.CreateAsync(user, password);
        if (!created.Succeeded)
            throw new AppException(400, "Doğrulama hatası", "Hesap oluşturulamadı.")
            {
                Errors = new Dictionary<string, string[]>
                {
                    ["Password"] = created.Errors.Select(e => e.Description).ToArray()
                }
            };

        await users.AddToRoleAsync(user, role);
        return user;
    }

    private async Task<AuthResponse> IssueAsync(AppUser user, CancellationToken ct)
    {
        var current = await ToCurrentUserAsync(user, ct);
        var (token, expiresAt) = tokens.Create(user, current.Roles);
        return new AuthResponse(token, expiresAt, current);
    }

    private async Task<CurrentUserDto> ToCurrentUserAsync(AppUser user, CancellationToken ct)
    {
        var roles = (await users.GetRolesAsync(user)).ToList();
        VolunteerApprovalStatus? status = null;
        if (roles.Contains(Roles.Volunteer))
            status = await db.VolunteerProfiles.Where(v => v.UserId == user.Id)
                .Select(v => (VolunteerApprovalStatus?)v.ApprovalStatus).FirstOrDefaultAsync(ct);

        return new CurrentUserDto(user.Id, user.FullName, user.Email ?? string.Empty, roles, status);
    }
}

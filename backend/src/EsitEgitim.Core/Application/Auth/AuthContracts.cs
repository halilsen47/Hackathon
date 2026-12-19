using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Auth;

public record RegisterStudentRequest(
    [Required, StringLength(150, MinimumLength = 3)] string FullName,
    [Required, EmailAddress] string Email,
    [Required, StringLength(100, MinimumLength = 8)] string Password,
    [EnumDataType(typeof(EducationLevel))] EducationLevel Level,
    [Range(1, 12)] int Grade,
    [StringLength(80)] string? City,
    [StringLength(1000)] string? Interests,
    bool NeedsCaptions);

/// <summary>
/// Gönüllü kaydı: bölüm, en az bir yetkinlik ve en az bir müsaitlik dilimi
/// zorunludur. Kayıt "Pending" durumunda açılır, admin onayı gerekir.
/// </summary>
public record RegisterVolunteerRequest(
    [Required, StringLength(150, MinimumLength = 3)] string FullName,
    [Required, EmailAddress] string Email,
    [Required, StringLength(100, MinimumLength = 8)] string Password,
    [StringLength(150)] string? University,
    [Required, StringLength(150, MinimumLength = 2)] string Department,
    [StringLength(150)] string? Occupation,
    [StringLength(2000)] string? Bio,
    [Required, MinLength(1)] List<ExpertiseInput> Expertises,
    [Required, MinLength(1)] List<AvailabilityInput> Availability);

public record RegisterDonorRequest(
    [Required, StringLength(150, MinimumLength = 3)] string FullName,
    [Required, EmailAddress] string Email,
    [Required, StringLength(100, MinimumLength = 8)] string Password);

public record LoginRequest(
    [Required, EmailAddress] string Email,
    [Required] string Password);

public record CurrentUserDto(
    Guid Id,
    string FullName,
    string Email,
    IReadOnlyList<string> Roles,
    /// <summary>Yalnızca gönüllüler için: onay durumu.</summary>
    VolunteerApprovalStatus? VolunteerStatus);

public record AuthResponse(string AccessToken, DateTime ExpiresAt, CurrentUserDto User);

public interface IAuthService
{
    Task<AuthResponse> RegisterStudentAsync(RegisterStudentRequest request, CancellationToken ct);
    Task<AuthResponse> RegisterVolunteerAsync(RegisterVolunteerRequest request, CancellationToken ct);
    Task<AuthResponse> RegisterDonorAsync(RegisterDonorRequest request, CancellationToken ct);
    Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct);
    Task<CurrentUserDto> GetCurrentUserAsync(Guid userId, CancellationToken ct);
}

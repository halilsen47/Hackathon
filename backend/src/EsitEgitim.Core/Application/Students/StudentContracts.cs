using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Students;

public record StudentProfileDto(
    Guid UserId,
    string FullName,
    string Email,
    EducationLevel Level,
    int Grade,
    string? City,
    string? Interests,
    bool NeedsCaptions);

public record UpdateStudentProfileRequest(
    [EnumDataType(typeof(EducationLevel))] EducationLevel Level,
    [Range(1, 12)] int Grade,
    [StringLength(80)] string? City,
    [StringLength(1000)] string? Interests,
    bool NeedsCaptions);

public interface IStudentService
{
    Task<StudentProfileDto> GetMineAsync(Guid userId, CancellationToken ct);
    Task<StudentProfileDto> UpdateMineAsync(Guid userId, UpdateStudentProfileRequest request, CancellationToken ct);
}

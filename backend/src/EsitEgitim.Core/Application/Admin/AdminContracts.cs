using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Application.Volunteers;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Admin;

public record ReviewVolunteerRequest([StringLength(1000)] string? Note);

/// <summary>
/// Gönüllü onay akışı:
/// Pending → Approved | Rejected,
/// Approved → Suspended,
/// Rejected | Suspended → Approved (yeniden onay).
/// </summary>
public interface IVolunteerReviewService
{
    Task<PagedResult<VolunteerProfileDto>> ListAsync(VolunteerApprovalStatus? status, int page, int pageSize, CancellationToken ct);
    Task<VolunteerProfileDto> GetAsync(Guid volunteerId, CancellationToken ct);
    Task<VolunteerProfileDto> ApproveAsync(Guid volunteerId, Guid adminId, string? note, CancellationToken ct);
    Task<VolunteerProfileDto> RejectAsync(Guid volunteerId, Guid adminId, string? note, CancellationToken ct);
    Task<VolunteerProfileDto> SuspendAsync(Guid volunteerId, Guid adminId, string? note, CancellationToken ct);
}

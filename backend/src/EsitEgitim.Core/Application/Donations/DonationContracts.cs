using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Donations;

public record CreateNeedRequest(
    [Required, StringLength(200, MinimumLength = 5)] string Title,
    [StringLength(2000)] string? Description,
    NeedCategory Category,
    [Range(1, 50)] int Quantity);

public record NeedQuery(NeedCategory? Category = null, EducationLevel? Level = null, string? City = null, int Page = 1, int PageSize = 20);

public record CreatePledgeRequest([Range(1, 50)] int Quantity, [StringLength(500)] string? Note);

/// <summary>
/// İhtiyaç ilanı. Öğrencinin gizliliği için yalnızca adı (soyadı yok), kademe/sınıf ve şehir görünür.
/// </summary>
public record NeedDto(
    Guid Id,
    string Title,
    string? Description,
    NeedCategory Category,
    int Quantity,
    /// <summary>İptal edilmemiş taahhütlerin toplamı.</summary>
    int PledgedQuantity,
    int DeliveredQuantity,
    DonationNeedStatus Status,
    string StudentFirstName,
    EducationLevel? StudentLevel,
    int? StudentGrade,
    string? City,
    DateTime CreatedAt,
    /// <summary>İhtiyacın sahibi istek yapan öğrenci mi.</summary>
    bool IsMine,
    /// <summary>Öğrencinin kendi ilanında ve adminde dolu; bağışçı listesinde yalnızca kendi taahhütleri.</summary>
    IReadOnlyList<PledgeDto> Pledges);

public record PledgeDto(
    Guid Id,
    Guid NeedId,
    string NeedTitle,
    /// <summary>Bağışçının adı (yalnızca ad).</summary>
    string DonorFirstName,
    int Quantity,
    string? Note,
    PledgeStatus Status,
    DateTime CreatedAt);

public interface IDonationService
{
    Task<NeedDto> CreateNeedAsync(Guid studentId, CreateNeedRequest request, CancellationToken ct);
    Task<Common.PagedResult<NeedDto>> SearchAsync(NeedQuery query, Guid userId, CancellationToken ct);
    Task<NeedDto> GetAsync(Guid needId, Guid userId, bool isAdmin, CancellationToken ct);
    Task<IReadOnlyList<NeedDto>> GetMyNeedsAsync(Guid studentId, CancellationToken ct);
    Task<NeedDto> CloseNeedAsync(Guid needId, Guid userId, bool isAdmin, CancellationToken ct);

    Task<PledgeDto> PledgeAsync(Guid needId, Guid donorId, CreatePledgeRequest request, CancellationToken ct);
    Task<IReadOnlyList<PledgeDto>> GetMyPledgesAsync(Guid donorId, CancellationToken ct);
    Task<PledgeDto> CancelPledgeAsync(Guid pledgeId, Guid donorId, CancellationToken ct);
    /// <summary>Öğrenci bağışı teslim aldığını onaylar.</summary>
    Task<PledgeDto> ConfirmDeliveryAsync(Guid pledgeId, Guid studentId, CancellationToken ct);
}

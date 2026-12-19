using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Application.Common;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Complaints;

/// <summary>Şikâyet nedenleri (sabit liste; frontend Türkçe etiketleri gösterir).</summary>
public static class ComplaintReasons
{
    public const string InappropriateLanguage = "InappropriateLanguage"; // Uygunsuz dil / davranış
    public const string Harassment = "Harassment";                       // Taciz, rahatsız edici istek
    public const string PersonalInfo = "PersonalInfo";                   // Kişisel bilgi / iletişim isteme
    public const string NoShow = "NoShow";                               // Derse/oturuma gelmedi
    public const string Spam = "Spam";                                   // Reklam, alakasız içerik
    public const string Other = "Other";

    public static readonly string[] All = [InappropriateLanguage, Harassment, PersonalInfo, NoShow, Spam, Other];
}

public record CreateComplaintRequest(
    Guid ReportedUserId,
    /// <summary>İsteğe bağlı: şikâyetin ilgili olduğu oturum. Verilirse iki taraf da o oturumda olmalı.</summary>
    Guid? SessionId,
    /// <summary>ComplaintReasons değerlerinden biri.</summary>
    [Required] string Reason,
    [StringLength(2000)] string? Description);

/// <summary>Şikâyet edenin gördüğü hali (karşı tarafın yalnızca adı).</summary>
public record MyComplaintDto(
    Guid Id,
    string ReportedUserName,
    Guid? SessionId,
    string Reason,
    string? Description,
    ComplaintStatus Status,
    DateTime CreatedAt,
    DateTime? ResolvedAt);

/// <summary>Admin panelindeki hali.</summary>
public record AdminComplaintDto(
    Guid Id,
    ComplaintUserDto Reporter,
    ComplaintUserDto Reported,
    Guid? SessionId,
    string? SessionTitle,
    SessionType? SessionType,
    string Reason,
    string? Description,
    ComplaintStatus Status,
    string? AdminNote,
    DateTime CreatedAt,
    DateTime? ResolvedAt);

/// <param name="Roles">"Student", "Volunteer", "Donor", "Admin".</param>
/// <param name="ComplaintCount">Bu kullanıcı hakkındaki toplam şikâyet sayısı.</param>
/// <param name="VolunteerStatus">Gönüllüyse onay durumu.</param>
public record ComplaintUserDto(
    Guid Id,
    string FullName,
    string Email,
    IReadOnlyList<string> Roles,
    bool IsBanned,
    int ComplaintCount,
    VolunteerApprovalStatus? VolunteerStatus);

/// <summary>Şikâyet sonucunda şikâyet edilen kullanıcıya uygulanacak işlem.</summary>
public enum ComplaintAction
{
    /// <summary>Yalnızca kaydı kapat (uyarı sözlü/haricen yapılır).</summary>
    None = 0,
    /// <summary>Gönüllüyü askıya al (soru, ders, özel ders alamaz; yeniden onaylanabilir).</summary>
    SuspendVolunteer = 1,
    /// <summary>Kullanıcıyı yasakla (giriş yapamaz, listelerde görünmez).</summary>
    BanUser = 2
}

public record ResolveComplaintRequest(ComplaintAction Action, [StringLength(1000)] string? Note);

public record ComplaintNoteRequest([StringLength(1000)] string? Note);

public interface IComplaintService
{
    Task<MyComplaintDto> CreateAsync(Guid reporterId, CreateComplaintRequest request, CancellationToken ct);
    Task<IReadOnlyList<MyComplaintDto>> GetMineAsync(Guid reporterId, CancellationToken ct);

    Task<PagedResult<AdminComplaintDto>> ListAsync(ComplaintStatus? status, int page, int pageSize, CancellationToken ct);
    Task<AdminComplaintDto> GetAsync(Guid id, CancellationToken ct);
    Task<AdminComplaintDto> StartReviewAsync(Guid id, Guid adminId, CancellationToken ct);
    Task<AdminComplaintDto> ResolveAsync(Guid id, Guid adminId, ResolveComplaintRequest request, CancellationToken ct);
    Task<AdminComplaintDto> DismissAsync(Guid id, Guid adminId, string? note, CancellationToken ct);
    /// <summary>Yasağı kaldırır (gönüllüyse onay durumu değişmez; gerekirse ayrıca onaylanır).</summary>
    Task<ComplaintUserDto> UnbanAsync(Guid userId, CancellationToken ct);
}

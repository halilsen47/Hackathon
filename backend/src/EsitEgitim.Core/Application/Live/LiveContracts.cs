using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Live;

/// <summary>Kullanıcının canlı oturum odasına girme hakkı (veritabanından doğrulanmış).</summary>
public record RoomAccess(
    Guid SessionId,
    string Title,
    bool IsVolunteer,
    Guid VolunteerId,
    bool CaptionsEnabled);

/// <summary>Kullanıcının şu an canlı olan oturumu (sayfa yenilenince odaya geri dönmek için).</summary>
public record ActiveSessionDto(
    Guid SessionId,
    SessionType Type,
    string Title,
    string? MeetingUrl,
    bool CaptionsEnabled,
    DateTime StartsAt,
    /// <summary>Eğitmen mi (true) öğrenci mi (false) olarak katılıyor.</summary>
    bool IsVolunteer,
    /// <summary>Anlık soru oturumunda sorunun Id'si (bitirmek için /api/questions/{id}/complete).</summary>
    Guid? QuestionId);

public interface ILiveSessionService
{
    /// <summary>Kullanıcının (eğitmen veya katılımcı olarak) canlı oturumu; yoksa null.</summary>
    Task<ActiveSessionDto?> GetActiveAsync(Guid userId, CancellationToken ct);

    /// <summary>
    /// Oturum canlıysa ve kullanıcı oturumun eğitmeni veya katılımcısıysa erişim bilgisini döner.
    /// Aksi halde 404 (üye değil) veya 409 (oturum canlı değil).
    /// </summary>
    Task<RoomAccess> GetRoomAccessAsync(Guid sessionId, Guid userId, CancellationToken ct);
}

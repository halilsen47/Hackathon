using EsitEgitim.Core.Application.Lessons;
using EsitEgitim.Core.Application.Questions;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Notifications;

/// <summary>
/// Kullanıcılara anlık bildirim (API katmanında SignalR ile gerçeklenir).
/// Bildirim hataları iş akışını bozmaz.
/// </summary>
public interface INotifier
{
    /// <summary>Eğitmene yeni çağrı düştü. SignalR olayı: "questionOffered".</summary>
    Task QuestionOfferedAsync(Guid volunteerId, IncomingOfferDto offer);

    /// <summary>Eğitmendeki çağrı geri çekildi (timeout / cancelled). Olay: "offerWithdrawn".</summary>
    Task OfferWithdrawnAsync(Guid volunteerId, Guid offerId, string reason);

    /// <summary>Sorunun durumu değişti. Olay: "questionUpdated".</summary>
    Task QuestionUpdatedAsync(Guid userId, QuestionDto question);

    /// <summary>Eğitmenin müsaitlik durumu sistem tarafından değişti. Olay: "presenceChanged".</summary>
    Task PresenceChangedAsync(Guid volunteerId, PresenceStatus presence);

    /// <summary>Açık ders başladı (kayıtlı öğrencilere). Olay: "lessonStarted".</summary>
    Task LessonStartedAsync(IReadOnlyCollection<Guid> studentIds, LessonEventDto lesson);

    /// <summary>Açık ders iptal edildi (kayıtlı öğrencilere). Olay: "lessonCancelled".</summary>
    Task LessonCancelledAsync(IReadOnlyCollection<Guid> studentIds, LessonEventDto lesson);

    /// <summary>Özel ders isteği değişti (yeni istek, karşı teklif, kabul, ret, iptal, başladı, bitti). Olay: "privateRequestUpdated".</summary>
    Task PrivateRequestUpdatedAsync(Guid userId, PrivateRequests.PrivateRequestDto request);

    /// <summary>Öğrencinin ihtiyaç ilanına taahhüt geldi / iptal edildi. Olay: "donationUpdated".</summary>
    Task DonationUpdatedAsync(Guid studentId, Donations.NeedDto need);

    /// <summary>Canlı oturum bitti: odadaki herkese "sessionEnded"; oda (tahta, altyazı) kapanır.</summary>
    Task SessionEndedAsync(Guid sessionId);
}

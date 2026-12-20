using System.ComponentModel.DataAnnotations;
using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Mentor;

/// <param name="Role">"user" (öğrenci) veya "assistant" (önceki yapay zeka cevabı).</param>
public record MentorChatMessage(
    [Required, RegularExpression("^(user|assistant)$", ErrorMessage = "Rol 'user' veya 'assistant' olmalı.")] string Role,
    [Required, StringLength(4000, MinimumLength = 1)] string Content);

/// <summary>
/// Sohbet geçmişi sunucuda tutulmaz: frontend her istekte geçmişi (en fazla 20 mesaj) gönderir,
/// son mesaj öğrencinin yeni mesajıdır.
/// </summary>
public record MentorChatRequest([Required, MinLength(1), MaxLength(20)] IReadOnlyList<MentorChatMessage> Messages);

public record MentorSuggestionDto(
    Guid VolunteerId,
    string FullName,
    string Department,
    string? University,
    /// <summary>Önerilme nedeni: eşleşen bölüm/alan.</summary>
    string Field,
    double RatingAverage,
    int RatingCount,
    PresenceStatus Presence);

public record MentorChatReplyDto(
    string Reply,
    IReadOnlyList<string> SuggestedFields,
    IReadOnlyList<MentorSuggestionDto> SuggestedMentors,
    /// <summary>"llm" (yapay zeka), "fallback" (servisin kendi yedeği), "backend" (servise ulaşılamadı).</summary>
    string Source);

public interface IMentorService
{
    Task<MentorChatReplyDto> ChatAsync(Guid studentId, MentorChatRequest request, CancellationToken ct);
}

using EsitEgitim.Core.Domain.Enums;

namespace EsitEgitim.Core.Application.Ai;

// Yapay zeka servisiyle sözleşme. Ayrıntı: docs/ai-contract.md

public record AnalyzeRequest(string Text, EducationLevel Level, int Grade);

/// <summary>TopicCode shared/curriculum.json'daki bir kod olmalı; emin değilse null.</summary>
public record AnalyzeResult(string? TopicCode, int Difficulty, double Confidence);

public record RankQuestion(
    string Text, string? TopicCode, string? Subject, EducationLevel Level, int Grade, int? Difficulty);

public record RankExpertise(
    ExpertiseKind Kind, EducationLevel? Level, string? Subject, string? TopicCode, string? MentorshipField);

/// <param name="Bio">Gönüllünün kendini anlattığı metin (en fazla 500 karakter; boşsa null).</param>
public record RankCandidate(
    Guid VolunteerId, string Department, string? University,
    double RatingAverage, int RatingCount, IReadOnlyList<RankExpertise> Expertises,
    string? Bio = null);

public record RankRequest(RankQuestion Question, IReadOnlyList<RankCandidate> Candidates);

/// <summary>Score 0-1 arası; yüksek olan önce.</summary>
public record RankedVolunteer(Guid VolunteerId, double Score);

// ---------- /mentor/chat (kariyer mentorluğu sohbeti)

public record AiMentorStudent(EducationLevel? Level, int? Grade, string? Interests);

/// <param name="Role">"user" (öğrenci) veya "assistant" (önceki yapay zeka cevabı).</param>
public record AiChatMessage(string Role, string Content);

public record AiMentorInfo(
    Guid VolunteerId, string FirstName, string Department, string? University, string? Occupation,
    IReadOnlyList<string> MentorshipFields, double RatingAverage, int RatingCount, bool IsAvailable);

public record AiMentorChatRequest(AiMentorStudent Student, IReadOnlyList<AiChatMessage> Messages, IReadOnlyList<AiMentorInfo> Mentors);

public record AiSuggestedMentor(Guid VolunteerId, string Field, double Score);

/// <param name="Source">"llm", "fallback" (servisin kendi yedeği) veya "backend" (servise ulaşılamadı).</param>
public record AiMentorChatResult(
    string Reply, IReadOnlyList<string> SuggestedFields, IReadOnlyList<AiSuggestedMentor> SuggestedMentors, string Source);

// ---------- /solve (fotoğraflı veya yazılı soru çözümü)

public record AiSolveStudent(EducationLevel Level, int Grade);

/// <param name="ImageBase64">Fotoğraf (base64, önek yok); yoksa Text zorunlu.</param>
/// <param name="MimeType">"image/jpeg", "image/png" veya "image/webp".</param>
/// <param name="Text">Öğrencinin yazdığı/düzelttiği soru metni ya da fotoğrafla birlikte notu.</param>
public record AiSolveRequest(string? ImageBase64, string? MimeType, string? Text, AiSolveStudent Student);

/// <param name="Source">"gemini", "llm", "fallback" (servisin kendi yedeği) veya "backend" (servise ulaşılamadı).</param>
public record AiSolveResult(
    string RecognizedText, string? Subject, string Answer, string Explanation, bool Confident, string Source);

public interface IAiClient
{
    Task<AiMentorChatResult> MentorChatAsync(AiMentorChatRequest request, CancellationToken ct);
    Task<AiSolveResult> SolveAsync(AiSolveRequest request, CancellationToken ct);

    Task<AnalyzeResult> AnalyzeAsync(AnalyzeRequest request, CancellationToken ct);
    Task<IReadOnlyList<RankedVolunteer>> RankAsync(RankRequest request, CancellationToken ct);
}

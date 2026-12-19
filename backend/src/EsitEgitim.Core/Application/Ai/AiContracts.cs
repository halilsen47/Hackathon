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

public interface IAiClient
{
    Task<AnalyzeResult> AnalyzeAsync(AnalyzeRequest request, CancellationToken ct);
    Task<IReadOnlyList<RankedVolunteer>> RankAsync(RankRequest request, CancellationToken ct);
}

"""Backend ile ortak JSON sözleşmesi: docs/ai-contract.md.

Alan adları camelCase, enum'lar metin. Backend'in beklediği alanlar zorunlu; ek alanlar
(topic, alternatives, needsClarification ...) bilgi amaçlıdır, backend bunları yok sayar.
"""

from typing import Literal

from pydantic import BaseModel, Field

Level = Literal["Ilkokul", "Ortaokul", "Lise"]
ExpertiseKind = Literal["Curriculum", "Mentorship"]


# ---------- /analyze

class AnalyzeRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=2000, description="Öğrencinin soru metni")
    level: Level | None = Field(None, description="Öğrencinin kademesi")
    grade: int | None = Field(None, ge=1, le=12, description="Öğrencinin sınıfı")
    subject: str | None = Field(None, description="İsteğe bağlı ders süzgeci, örn. 'Matematik'")


class TopicRef(BaseModel):
    code: str
    level: str
    grade: int
    subject: str
    unit: str
    topic: str


class Alternative(BaseModel):
    code: str
    topic: str
    similarity: float


class AnalyzeResponse(BaseModel):
    # sözleşme alanları
    topicCode: str | None = Field(None, description="curriculum.json kodu; emin değilse null")
    difficulty: int = Field(..., ge=1, le=5, description="1 kolay - 5 zor")
    confidence: float = Field(..., ge=0, le=1)
    # ek bilgi alanları
    topic: TopicRef | None = None
    needsClarification: bool = False
    alternatives: list[Alternative] = Field(default_factory=list)
    source: str = Field(..., description="'llm' ya da 'embedding' (LLM hata verdiyse yedek)")
    latencyMs: int = 0


# ---------- /rank

class RankQuestion(BaseModel):
    text: str
    topicCode: str | None = None
    subject: str | None = None
    level: Level
    grade: int
    difficulty: int | None = None


class RankExpertise(BaseModel):
    kind: ExpertiseKind
    level: Level | None = None
    subject: str | None = None
    topicCode: str | None = None
    mentorshipField: str | None = None


class RankCandidate(BaseModel):
    volunteerId: str
    department: str = ""
    university: str | None = None
    ratingAverage: float = 0
    ratingCount: int = 0
    bio: str | None = Field(None, description="Gönüllünün kendi yazdığı tanıtım (en fazla 500 karakter kullanılır)")
    expertises: list[RankExpertise] = Field(default_factory=list)


class RankRequest(BaseModel):
    question: RankQuestion
    candidates: list[RankCandidate] = Field(default_factory=list, max_length=50)


class RankedVolunteer(BaseModel):
    volunteerId: str
    score: float
    # ek bilgi: skorun bileşenleri (jüriye/hata ayıklamaya açıklama için)
    breakdown: dict[str, float | None] = Field(default_factory=dict)


class RankResponse(BaseModel):
    ranking: list[RankedVolunteer]
    latencyMs: int = 0

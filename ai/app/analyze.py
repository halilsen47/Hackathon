"""Soru/konu analizi: embedding ile aday konular, qwen3:8b ile seçim.

Model konu uyduramaz: çıktı şeması, seçimi aday kodlarla (enum) sınırlar.
"""

from __future__ import annotations

import json
import os
import time

from ollama import chat

from app.schemas import Alternative, AnalyzeRequest, AnalyzeResponse, TopicRef
from app.topic_index import TopicIndex

LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:8b")
LLM_OPTIONS = {"temperature": 0, "num_ctx": 4096}
TOP_K = 5
NONE_CODE = "YOK"
CLARIFY_BELOW = 0.5  # güven bunun altındaysa needsClarification=true
NULL_BELOW = 0.4     # güven bunun altındaysa topicCode=null (sözleşme: emin değilsen null)


def level_of(grade: int | None) -> str | None:
    if grade is None:
        return None
    return "Ilkokul" if grade <= 4 else "Ortaokul" if grade <= 8 else "Lise"

SYSTEM_PROMPT = (
    "Sen Türkiye'deki MEB müfredatını bilen bir eğitim asistanısın. "
    "Bir öğrencinin sorusunu ve aday konu listesini alacaksın. "
    "Görevin: sorunun hangi konuya ait olduğunu SADECE aday listesinden seçmek. "
    f"Hiçbiri uymuyorsa '{NONE_CODE}' seç. "
    "Zorluk: 1 çok kolay, 3 orta, 5 çok zor (o sınıf düzeyindeki bir öğrenciye göre). "
    "Güven: 0 ile 1 arasında, seçimine ne kadar eminsin."
)


def _schema(codes: list[str]) -> dict:
    return {
        "type": "object",
        "properties": {
            "code": {"type": "string", "enum": codes + [NONE_CODE]},
            "difficulty": {"type": "integer", "minimum": 1, "maximum": 5},
            "confidence": {"type": "number", "minimum": 0, "maximum": 1},
        },
        "required": ["code", "difficulty", "confidence"],
    }


def analyze(index: TopicIndex, req: AnalyzeRequest) -> AnalyzeResponse:
    t0 = time.time()
    level = req.level or level_of(req.grade)
    candidates = index.search(req.text, k=TOP_K, grade=req.grade, subject=req.subject, level=level)
    if not candidates:  # ders süzgeci her şeyi elediyse yalnızca kademeyle dene
        candidates = index.search(req.text, k=TOP_K, grade=req.grade, level=level)

    alternatives = [Alternative(code=t.code, topic=t.topic, similarity=round(s, 3)) for t, s in candidates]
    cand_lines = "\n".join(
        f"- {t.code}: {t.subject} {t.grade}. sınıf, {t.unit} / {t.topic} ({t.desc})" for t, _ in candidates
    )
    grade_txt = f"{req.grade}. sınıf" if req.grade else "bilinmiyor"
    user_msg = f"Öğrencinin sınıfı: {grade_txt}\nSoru: {req.text}\n\nAday konular:\n{cand_lines}"

    try:
        r = chat(
            model=LLM_MODEL,
            messages=[{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user_msg}],
            format=_schema([t.code for t, _ in candidates]),
            think=False,
            keep_alive=-1,
            options=LLM_OPTIONS,
        )
        out = json.loads(r.message.content)
        code = out["code"]
        topic = index.by_code.get(code) if code != NONE_CODE else None
        confidence = float(out["confidence"]) if topic else 0.0
        resp = AnalyzeResponse(
            topicCode=topic.code if topic and confidence >= NULL_BELOW else None,
            difficulty=int(out["difficulty"]),
            confidence=round(confidence, 2),
            topic=TopicRef(**topic.short()) if topic else None,
            needsClarification=topic is None or confidence < CLARIFY_BELOW,
            alternatives=alternatives,
            source="llm",
            latencyMs=0,
        )
    except Exception as e:  # LLM erişilemezse tanıtım durmasın: embedding sonucuna düş
        print(f"LLM hatası, embedding yedeği kullanılıyor: {e!r}")
        best, sim = candidates[0]
        conf = round(max(0.0, min(1.0, sim)), 2)
        resp = AnalyzeResponse(
            topicCode=best.code if conf >= NULL_BELOW else None,
            difficulty=3,
            confidence=conf,
            topic=TopicRef(**best.short()),
            needsClarification=sim < 0.55,
            alternatives=alternatives,
            source="embedding",
            latencyMs=0,
        )

    resp.latencyMs = int((time.time() - t0) * 1000)
    return resp

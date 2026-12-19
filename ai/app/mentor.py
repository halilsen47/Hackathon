"""Kariyer mentorluğu sohbeti (/mentor/chat). TASLAK: docs/ai-contract.md'de henüz yok, Halil'in onayı bekleniyor.

Akış:
1. Öğrencinin son mesajları + ilgi alanları ile bölüm kartlarından en yakın 4'ü bulunur (RAG, bge-m3).
2. qwen3:8b yalnızca bu kartlara dayanarak cevap yazar ve 0-3 bölüm önerir (öneriler kart adlarıyla sınırlı).
3. Önerilen bölümlere uyan mentorlar servis kodunda, embedding benzerliğiyle seçilir (model kimlik uyduramaz).

Güvenlik: gönüllülerin yazdığı hiçbir metin (bio, mentorluk alanı) LLM'e verilmez. LLM'e giden tek
dış metin öğrencinin kendi mesajlarıdır.
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path

import numpy as np
from ollama import chat

from app.schemas import MentorChatRequest, MentorChatResponse, MentorInfo, SuggestedMentor
from app.topic_index import AI_DIR, embed_cached, embed_texts

LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:8b")
CARDS_PATH = AI_DIR / "data" / "department_cards.json"
HISTORY_TURNS = 8          # LLM'e giden son mesaj sayısı
MSG_MAX_CHARS = 1000
CARD_K = 4
MENTOR_K = 3
MENTOR_MIN_SIM = 0.55      # bölüm adı ↔ mentorluk alanı benzerliği alt sınırı
LLM_OPTIONS = {"temperature": 0.4, "num_ctx": 4096, "num_predict": 450}

SYSTEM_PROMPT = """Sen gönüllülük temelli bir eğitim platformunda lise öğrencilerine bölüm ve kariyer seçiminde yardım eden, sıcak ve samimi bir mentorluk asistanısın.

Kurallar:
- Türkçe, sade ve cesaretlendirici yaz. Öğrenciye "sen" diye hitap et.
- Bölümler hakkında YALNIZCA aşağıdaki "Bölüm bilgileri" kısmındaki bilgilere dayan. Orada olmayan bir bilgiyi (taban puan, sıralama, maaş, belirli üniversiteler) uydurma; bilmiyorsan bunu söyle ve mentorla konuşmasını öner.
- Cevabın en fazla 5-6 kısa cümle olsun. Gerekirse öğrenciyi tanımak için sonunda tek bir soru sor.
- Kararı öğrenci verir: "kesinlikle şunu seç" deme, seçenekleri ve neye bağlı olduğunu anlat.
- Uygun olduğunda platformdaki gönüllü mentorlarla görüşmesini öner (mentor adları ayrıca gösterilecek, sen isim yazma).
- Konu bölüm/kariyer seçimi dışına çıkarsa kibarca bu konuya geri dön.
- suggestedFields: sohbete en uygun 0-3 bölüm, yalnızca verilen listeden. Sohbet henüz bir bölüme yönelmediyse boş bırak."""


class MentorEngine:
    def __init__(self) -> None:
        data = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
        self.cards = data["cards"]
        self.names = [c["name"] for c in self.cards]
        texts = [f"{c['name']}. {c['studies']} {c['careers']} {c['fits']}" for c in self.cards]
        self.card_vecs = embed_cached(texts)
        self.name_vecs = embed_cached(self.names)

    # ---------- RAG
    def _retrieve(self, query: str) -> list[dict]:
        q = embed_texts([query])[0]
        order = np.argsort(-(self.card_vecs @ q))[:CARD_K]
        return [self.cards[i] for i in order]

    @staticmethod
    def _card_text(c: dict) -> str:
        return (f"### {c['name']} (puan türü {c['scoreType']}, {c['years']} yıl)\n"
                f"Neler okunur: {c['studies']}\nİş alanları: {c['careers']}\n"
                f"Kimlere uygun: {c['fits']}\nBilinmesi gerekenler: {c['consider']}")

    # ---------- mentor eşleştirme (LLM yok)
    def _match_mentors(self, fields: list[str], mentors: list[MentorInfo]) -> list[SuggestedMentor]:
        if not fields or not mentors:
            return []
        field_vecs = np.asarray([self.name_vecs[self.names.index(f)] for f in fields])
        best: dict[str, SuggestedMentor] = {}
        for m in mentors:
            texts = [t.strip()[:150] for t in m.mentorshipFields if t and t.strip()]
            if not texts:
                continue
            mv = embed_cached(texts)
            sims = mv @ field_vecs.T                      # [mentor alanı x önerilen bölüm]
            i, j = np.unravel_index(int(np.argmax(sims)), sims.shape)
            sim = float(sims[i, j])
            if sim < MENTOR_MIN_SIM:
                continue
            rating = (m.ratingAverage * m.ratingCount + 4.0 * 3) / (m.ratingCount + 3) / 5
            score = 0.75 * sim + 0.15 * rating + 0.10 * (1.0 if m.isAvailable else 0.0)
            best[m.volunteerId] = SuggestedMentor(volunteerId=m.volunteerId, field=fields[j], score=round(score, 3))
        return sorted(best.values(), key=lambda s: s.score, reverse=True)[:MENTOR_K]

    # ---------- ana akış
    def chat(self, req: MentorChatRequest) -> MentorChatResponse:
        t0 = time.time()
        history = req.messages[-HISTORY_TURNS:]
        user_msgs = [m.content[:MSG_MAX_CHARS] for m in history if m.role == "user"]
        interests = (req.student.interests or "").strip()[:300]
        query = " ".join(user_msgs[-3:] + ([interests] if interests else []))
        cards = self._retrieve(query)
        allowed = [c["name"] for c in cards]

        profile = []
        if req.student.grade:
            profile.append(f"{req.student.grade}. sınıf")
        if req.student.level:
            profile.append(req.student.level)
        if interests:
            profile.append(f"ilgi alanları: {interests}")
        system = (SYSTEM_PROMPT
                  + "\n\nÖğrenci: " + (", ".join(profile) or "bilgi yok")
                  + "\n\nBölüm bilgileri:\n" + "\n\n".join(self._card_text(c) for c in cards))
        schema = {
            "type": "object",
            "properties": {
                "reply": {"type": "string"},
                "suggestedFields": {"type": "array", "items": {"type": "string", "enum": allowed}, "maxItems": 3},
            },
            "required": ["reply", "suggestedFields"],
        }
        messages = [{"role": "system", "content": system}] + [
            {"role": m.role, "content": m.content[:MSG_MAX_CHARS]} for m in history
        ]

        try:
            r = chat(model=LLM_MODEL, messages=messages, format=schema, think=False,
                     keep_alive=-1, options=LLM_OPTIONS)
            out = json.loads(r.message.content)
            reply = out["reply"].strip()
            fields = [f for f in dict.fromkeys(out.get("suggestedFields", [])) if f in allowed][:3]
            source = "llm"
        except Exception as e:  # LLM yoksa sohbet tamamen ölmesin
            print(f"Mentor LLM hatası, yedek cevap: {e!r}")
            fields = allowed[:2]
            reply = ("Şu an ayrıntılı cevap veremiyorum. Sorduklarına en yakın bölümler: "
                     + ", ".join(fields) + ". Aşağıdaki mentorlarla görüşerek ilk elden bilgi alabilirsin.")
            source = "fallback"

        mentors = self._match_mentors(fields, req.mentors)
        return MentorChatResponse(reply=reply, suggestedFields=fields, suggestedMentors=mentors,
                                  source=source, latencyMs=int((time.time() - t0) * 1000))

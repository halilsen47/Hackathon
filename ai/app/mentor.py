"""Kariyer mentorluğu sohbeti (/mentor/chat). Sözleşme: docs/ai-contract.md 3. bölüm.

Akış:
1. Öğrencinin son mesajları + ilgi alanları ile bölüm kartlarından en yakın 4'ü bulunur (RAG, bge-m3).
2. qwen3:8b yalnızca bu kartlara dayanarak cevap yazar ve 0-3 bölüm önerir (öneriler kart adlarıyla sınırlı).
3. Önerilen bölümlere uyan mentorlar servis kodunda, embedding benzerliğiyle seçilir (model kimlik uyduramaz).

Cevap temizliği (app/reply_filter.py): model kurala uymasa da kişi adı ve maaş/ücret rakamı içeren
cümleler hem cevaptan hem de modele geri giden geçmişten çıkarılır.

Güvenlik: gönüllülerin yazdığı hiçbir metin (bio, mentorluk alanı) LLM'e verilmez. LLM'e giden tek
dış metin öğrencinin kendi mesajlarıdır.
"""

from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path

import numpy as np
from ollama import chat

from app.reply_filter import _SENTENCE, clean_text, tr_lower
from app.schemas import MentorChatRequest, MentorChatResponse, MentorInfo, SuggestedMentor
from app.topic_index import AI_DIR, embed_cached, embed_texts

LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:8b")
CARDS_PATH = AI_DIR / "data" / "department_cards.json"
HISTORY_TURNS = 8          # LLM'e giden son mesaj sayısı
MSG_MAX_CHARS = 1000
CARD_K = 4
MENTOR_K = 3
MENTOR_MIN_SIM = 0.45      # en yakın kart bile bu kadar uzaksa (ör. anlamsız alan) eşleştirme yok
NEAR_MIN_SIM = float(os.getenv("MENTOR_NEAR_MIN_SIM", "0.6"))  # yakın bölüm sayılma eşiği
NEAR_K = 2
# Önerilen bölümde mentor yokken modelin "aşağıdaki mentorlarla görüş" gibi cümleleri
_MENTOR_PROMISE = re.compile(r"(mentor\w*.*(görüş|konuş|danış|yardım|bilgi)|verebilirler|olabilirler|yardımcı olurlar)")
LLM_OPTIONS = {"temperature": 0.2, "num_ctx": 4096, "num_predict": 450}

SYSTEM_PROMPT = """Sen gönüllülük temelli bir eğitim platformunda ortaokul ve lise öğrencilerine bölüm/kariyer seçiminde ve sınava hazırlıkta yol gösteren, sıcak ve samimi bir mentorluk asistanısın.

Kurallar:
- Türkçe, sade ve cesaretlendirici yaz. Öğrenciye "sen" diye hitap et. Düz metin yaz: kalın yazı (**), başlık (#) ya da madde işareti kullanma.
- Hiçbir kişi adı yazma. Mentorları sen bilmiyorsun; uygun mentorlar cevabının altında ayrıca gösterilecek. Gerekirse yalnızca "aşağıdaki mentorlarla görüşebilirsin" de.
- Maaş, ücret veya kazanç rakamı verme. Sorulursa "bunu bilmiyorum, alanda çalışan bir mentora sorabilirsin" de.
- Görüşme ayarlayamaz, kimseyi yönlendiremez, randevu oluşturamazsın. Öğrenci mentorla görüşmek isterse cevabın altındaki kartlarda "Mentorluk görüşmesi iste" düğmesini kullanmasını söyle.
- Bölümler hakkında YALNIZCA aşağıdaki "Bölüm bilgileri" kısmına dayan. Orada olmayan bilgiyi (taban puan, sıralama, maaş, belirli üniversiteler) uydurma; bilmiyorsan söyle ve bir mentorla konuşmasını öner.
- Cevabın en fazla 5-6 kısa cümle olsun. Gerekirse öğrenciyi tanımak için sonunda tek bir soru sor.
- Kararı öğrenci verir: "kesinlikle şunu seç" deme, seçenekleri ve neye bağlı olduğunu anlat.

intent alanı:
- "bolum_kariyer": öğrenci bölüm, meslek, üniversite tercihi ya da hangi alana yöneleceği hakkında konuşuyor.
- "ders_calisma": sınav hazırlığı, çalışma planı, ders çalışma yöntemi soruyor (ör. YKS/LGS için plan). Kısa ve uygulanabilir öneriler ver.
- "diger": bunların dışı. Kibarca bölüm/kariyer ve ders çalışma konularına yardımcı olabileceğini söyle.

suggestedFields: YALNIZCA intent "bolum_kariyer" ise ve öğrenci bir ilgi alanı ya da bölüm belirttiyse, sohbete gerçekten uyan 0-3 bölüm (yalnızca verilen listeden). Emin değilsen boş bırak. Öğrenci mentor isteyip hiçbir alan belirtmediyse boş bırak ve hangi alanla ilgilendiğini sor."""


class MentorEngine:
    def __init__(self) -> None:
        data = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
        self.cards = data["cards"]
        self.names = [c["name"] for c in self.cards]
        texts = [f"{c['name']}. {c['studies']} {c['careers']} {c['fits']}" for c in self.cards]
        self.card_vecs = embed_cached(texts)
        self.name_vecs = embed_cached(self.names)
        self.known_terms = {n.lower() for n in self.names} | {
            w.lower() for n in self.names for w in n.replace("-", " ").split() if len(w) > 3}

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
    def _classify(self, texts: list[str]) -> list[tuple[int, float]]:
        """Her metni (mentorluk alanı, okuduğu bölüm) en yakın bölüm kartına atar.

        Sabit benzerlik eşiği işe yaramaz: bge-m3 kısa metinlerde ilgisiz alanlara da ~0.55 verir.
        Bu yüzden 'en yakın kart hangisi' sorusuna bakılır; ad ve kart içeriği benzerliği birlikte kullanılır.
        """
        vecs = embed_cached(texts)
        sims = 0.6 * (vecs @ self.name_vecs.T) + 0.4 * (vecs @ self.card_vecs.T)
        best = sims.argmax(axis=1)
        return [(int(b), float(sims[i, b])) for i, b in enumerate(best)]

    def _mentor_cards(self, mentors: list[MentorInfo]) -> dict[str, set[int]]:
        """Her mentorun alanlarını/bölümünü bölüm kartlarına atar: volunteerId -> kart indeksleri."""
        out: dict[str, set[int]] = {}
        for m in mentors:
            texts = [t.strip()[:150] for t in [*m.mentorshipFields, m.department] if t and t.strip()]
            if texts:
                out[m.volunteerId] = {c for c, sim in self._classify(texts) if sim >= MENTOR_MIN_SIM}
        return out

    @staticmethod
    def _rating(m: MentorInfo) -> float:
        return (m.ratingAverage * m.ratingCount + 4.0 * 3) / (m.ratingCount + 3) / 5

    def _match_mentors(self, fields: list[str], mentors: list[MentorInfo],
                       mcards: dict[str, set[int]]) -> list[SuggestedMentor]:
        """Önerilen bölümlerden birine doğrudan uyan mentorlar."""
        if not fields:
            return []
        field_rank = {self.names.index(f): r for r, f in enumerate(fields)}  # ilk önerilen bölüm en önemli
        out = []
        for m in mentors:
            ranks = [field_rank[c] for c in mcards.get(m.volunteerId, ()) if c in field_rank]
            if not ranks:
                continue
            r = min(ranks)
            score = 0.70 * (1.0 - 0.15 * r) + 0.20 * self._rating(m) + 0.10 * (1.0 if m.isAvailable else 0.0)
            out.append(SuggestedMentor(volunteerId=m.volunteerId, field=fields[r], score=round(score, 3)))
        return sorted(out, key=lambda s: s.score, reverse=True)[:MENTOR_K]

    def _nearby_mentors(self, fields: list[str], mentors: list[MentorInfo],
                        mcards: dict[str, set[int]]) -> list[SuggestedMentor]:
        """Önerilen bölümde mentor yoksa yakın bölümlerdeki mentorlar (ör. Fizik -> Matematik Müh.).

        Kartta 'field' mentorun kendi bölümüdür; öğrenci farkı görür. Skor doğrudan eşleşmeden düşüktür.
        """
        if not fields:
            return []
        fidx = [self.names.index(f) for f in fields]
        # bölümler arası yakınlık: ad + içerik benzerliği
        near = 0.5 * (self.name_vecs @ self.name_vecs[fidx].T) + 0.5 * (self.card_vecs @ self.card_vecs[fidx].T)
        out = []
        for m in mentors:
            best = max(((float(near[c].max()), c) for c in mcards.get(m.volunteerId, ())), default=None)
            if not best or best[0] < NEAR_MIN_SIM:
                continue
            sim, c = best
            score = 0.50 * sim + 0.20 * self._rating(m) + 0.10 * (1.0 if m.isAvailable else 0.0)
            out.append(SuggestedMentor(volunteerId=m.volunteerId, field=self.names[c], score=round(score, 3)))
        return sorted(out, key=lambda s: s.score, reverse=True)[:NEAR_K]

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
        mcards = self._mentor_cards(req.mentors)
        mentor_fields = sorted({self.names[c] for cs in mcards.values() for c in cs})
        mentor_line = ("Platformda gönüllü mentoru olan bölümler: " + ", ".join(mentor_fields) + ". "
                       if mentor_fields else "Şu an platformda hiç gönüllü mentor yok. ")
        mentor_line += ("Öğrencinin ilgilendiği bölüm bu listede yoksa o bölümde mentor olmadığını açıkça söyle; "
                        "\"aşağıdaki mentorlar\" deme.")
        system = (SYSTEM_PROMPT
                  + "\n\n" + mentor_line
                  + "\n\nÖğrenci: " + (", ".join(profile) or "bilgi yok")
                  + "\n\nBölüm bilgileri:\n" + "\n\n".join(self._card_text(c) for c in cards))
        schema = {
            "type": "object",
            "properties": {
                "intent": {"type": "string", "enum": ["bolum_kariyer", "ders_calisma", "diger"]},
                "reply": {"type": "string"},
                "suggestedFields": {"type": "array", "items": {"type": "string", "enum": allowed}, "maxItems": 3},
            },
            "required": ["intent", "reply", "suggestedFields"],
        }
        mentor_names = [m.firstName for m in req.mentors]
        # Geçmişteki asistan cevaplarını da temizle: yoksa model önceki uydurma adı/maaşı kopyalar.
        messages = [{"role": "system", "content": system}]
        for m in history:
            content = m.content[:MSG_MAX_CHARS]
            if m.role == "assistant":
                content = clean_text(content, mentor_names, self.known_terms, add_notes=False)
                if not content:
                    continue
            messages.append({"role": m.role, "content": content})

        try:
            r = chat(model=LLM_MODEL, messages=messages, format=schema, think=False,
                     keep_alive=-1, options=LLM_OPTIONS)
            out = json.loads(r.message.content)
            reply = clean_text(out["reply"], mentor_names, self.known_terms)
            fields = [f for f in dict.fromkeys(out.get("suggestedFields", [])) if f in allowed][:3]
            if out.get("intent") != "bolum_kariyer":
                fields = []  # ders çalışma / diğer: bölüm ve mentor önerisi yok
            source = "llm"
        except Exception as e:  # LLM yoksa sohbet tamamen ölmesin
            print(f"Mentor LLM hatası, yedek cevap: {e!r}")
            fields = allowed[:2]
            reply = ("Şu an ayrıntılı cevap veremiyorum. Sorduklarına en yakın bölümler: "
                     + ", ".join(fields) + ". Aşağıdaki mentorlarla görüşerek ilk elden bilgi alabilirsin.")
            source = "fallback"

        mentors = self._match_mentors(fields, req.mentors, mcards)
        if fields and not mentors and source == "llm":
            # Önerilen bölümde mentor yok: "mentorlarla görüş" vaadini sil, durumu açıkça söyle,
            # varsa yakın bölümlerdeki mentorları göster.
            mentors = self._nearby_mentors(fields, req.mentors, mcards)
            kept = [x.strip() for x in _SENTENCE.findall(reply)
                    if x.strip() and not _MENTOR_PROMISE.search(tr_lower(x))]
            note = f"Şu an platformda {fields[0]} alanında gönüllü mentor yok."
            note += (" Yakın alanlardaki aşağıdaki mentorlarla konuşabilirsin." if mentors
                     else " Başka bölümler hakkında soru sorabilir ya da daha sonra tekrar bakabilirsin.")
            reply = " ".join(kept + [note])
        return MentorChatResponse(reply=reply, suggestedFields=fields, suggestedMentors=mentors,
                                  source=source, latencyMs=int((time.time() - t0) * 1000))

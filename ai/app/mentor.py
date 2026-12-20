"""Kariyer mentorluğu ve eğitim rehberliği sohbeti (/mentor/chat).

Akış:
1. Öğrencinin mesajları + ilgi alanları ile en yakın 4 bölüm kartı bulunur (bge-m3 RAG).
2. Birincil LLM olarak Gemini (google_search grounding açık) çalışır -> source: "gemini".
3. Gemini hata verirse veya kota dolarsa yerel qwen3:8b devreye girer -> source: "llm".
4. İkisi de çalışmazsa güvenli yedek cevap döner -> source: "fallback".
5. Önerilen bölümlere uyan mentorlar yerelde bge-m3 embedding benzerliğiyle seçilir.
"""

from __future__ import annotations

import json
import os
import re
import time

import numpy as np
from ollama import chat

from app.gemini_client import generate_mentor_reply
from app.reply_filter import clean_text, drop_mentor_talk
from app.schemas import MentorChatRequest, MentorChatResponse, MentorInfo, SuggestedMentor
from app.topic_index import AI_DIR, embed_cached, embed_texts

LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:8b")
CARDS_PATH = AI_DIR / "data" / "department_cards.json"
HISTORY_TURNS = 10
MSG_MAX_CHARS = 4000
CARD_K = 4
MENTOR_K = 3
MENTOR_MIN_SIM = 0.45
NEAR_MIN_SIM = float(os.getenv("MENTOR_NEAR_MIN_SIM", "0.6"))
NEAR_K = 2
LLM_OPTIONS = {"temperature": 0.4, "num_ctx": 8192, "num_predict": 1500}

SYSTEM_PROMPT = """Sen gönüllülük temelli bir eğitim platformunda ortaokul ve lise öğrencilerine bölüm/kariyer seçiminde ve sınava hazırlıkta yol gösteren, sıcak ve samimi bir rehber asistansın.

Kurallar:
- Türkçe, akıcı, teşvik edici ve anlaşılır yaz. Öğrenciye "sen" diye hitap et.
- Markdown kullanabilirsin (başlıklar, madde işaretleri, kalın metin).
- Uzunluk sınırı yok: çalışma programı veya detaylı karşılaştırma istenirse günlere ve saatlere bölünmüş, uygulanabilir ve kapsamlı bir plan yaz.
- Hiçbir kişi adı (ör. Ayşe, Mehmet vb.) yazma.
- Mentorlardan HİÇ bahsetme ve mentor önerme; platformdaki mentor bilgisini sistem cevabın sonuna kendisi ekler.
- Görüşme ayarlayamaz, kimseyi yönlendiremez, randevu oluşturamazsın; böyle bir vaat verme.
- Maaş, ücret veya kazanç sorulursa: güncel verilerden yararlanarak yaklaşık bir aylık net TL aralığı ver, tarihini veya kaynağını belirt ve bu rakamların yıla, şehre, sektöre ve deneyime göre değiştiğini, kesin olmadığını açıkça söyle.
- Bölüm bilgileri öncelikli kaynağındır, ancak genel eğitim/sınav/meslek bilgini de kullanabilirsin. Taban puan ve sıralamaların yıldan yıla değiştiğini belirt ve YÖK Atlas'ı işaret et.
- Kararı öğrenci verir: dayatma yapma, seçenekleri ve artı/eksilerini açıkla.

Cevabının EN SONUNA, ayrı bir satır olarak yalnızca şu etiket satırını ekle (başka hiçbir şey ekleme):
META: {"intent": "bolum_kariyer|ders_calisma|diger", "suggestedFields": ["Bölüm 1", "Bölüm 2"]}

Etiket kuralları:
- intent "bolum_kariyer": bölüm, meslek, üniversite tercihi veya alan karşılaştırması.
- intent "ders_calisma": sınav hazırlığı, çalışma programı, konu/ders çalışma yöntemi.
- intent "diger": eğitimle ilgili diğer sorular.
- suggestedFields: YALNIZCA intent "bolum_kariyer" ise ve öğrenci ilgi alanı/bölüm belirttiyse, aşağıda verilen bölüm kartları listesinden en uygun 0-3 bölüm adını birebir yaz. Diğer durumlarda [] bırak."""

_META_RE = re.compile(r"META:\s*(\{.*\})\s*$", re.DOTALL)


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

    def _retrieve(self, query: str) -> list[dict]:
        q = embed_texts([query])[0]
        order = np.argsort(-(self.card_vecs @ q))[:CARD_K]
        return [self.cards[i] for i in order]

    @staticmethod
    def _card_text(c: dict) -> str:
        return (f"### {c['name']} (puan türü {c['scoreType']}, {c['years']} yıl)\n"
                f"Neler okunur: {c['studies']}\nİş alanları: {c['careers']}\n"
                f"Kimlere uygun: {c['fits']}\nBilinmesi gerekenler: {c['consider']}")

    def _classify(self, texts: list[str]) -> list[tuple[int, float]]:
        vecs = embed_cached(texts)
        sims = 0.6 * (vecs @ self.name_vecs.T) + 0.4 * (vecs @ self.card_vecs.T)
        best = sims.argmax(axis=1)
        return [(int(b), float(sims[i, b])) for i, b in enumerate(best)]

    def _mentor_cards(self, mentors: list[MentorInfo]) -> dict[str, set[int]]:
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
        if not fields:
            return []
        field_rank = {self.names.index(f): r for r, f in enumerate(fields)}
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
        if not fields:
            return []
        fidx = [self.names.index(f) for f in fields]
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

    @staticmethod
    def _parse_meta(raw_text: str, allowed: list[str]) -> tuple[str, str, list[str]]:
        intent = "bolum_kariyer"
        fields: list[str] = []
        m = _META_RE.search(raw_text)
        body = raw_text
        if m:
            body = raw_text[:m.start()].strip()
            try:
                meta = json.loads(m.group(1))
                if meta.get("intent") in ("bolum_kariyer", "ders_calisma", "diger"):
                    intent = meta["intent"]
                raw_fields = meta.get("suggestedFields") or []
                fields = [f for f in dict.fromkeys(raw_fields) if f in allowed][:3]
            except Exception:
                pass
        if intent != "bolum_kariyer":
            fields = []
        return body, intent, fields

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
        system = (SYSTEM_PROMPT
                  + "\n\nÖğrenci (kimlik gizli): " + (", ".join(profile) or "bilgi yok")
                  + "\n\nİzinli Bölüm Kartları (" + ", ".join(allowed) + "):\n"
                  + "\n\n".join(self._card_text(c) for c in cards))

        mentor_names = [m.firstName for m in req.mentors]
        chat_history = []
        for m in history:
            content = m.content[:MSG_MAX_CHARS]
            if m.role == "assistant":
                content = clean_text(drop_mentor_talk(content), mentor_names, self.known_terms, add_notes=False)
                if not content:
                    continue
            chat_history.append({"role": m.role, "content": content})

        raw_reply = None
        source = "fallback"
        fields: list[str] = []

        # 1. Öncelik: Gemini + Google Search Grounding
        try:
            raw_reply = generate_mentor_reply(system_prompt=system, contents=chat_history, use_search=False)
            source = "gemini"
        except Exception as e:
            print(f"[mentor] Gemini hatası, yerel qwen3:8b yedeğine geçiliyor: {e!r}")

        # 2. Yedek: Yerel Ollama qwen3:8b
        if raw_reply is None:
            try:
                ollama_msgs = [{"role": "system", "content": system}] + chat_history
                r = chat(model=LLM_MODEL, messages=ollama_msgs, think=False, keep_alive=-1, options=LLM_OPTIONS)
                raw_reply = r.message.content
                source = "llm"
            except Exception as e:
                print(f"[mentor] Ollama hatası, fallback cevaba düşülüyor: {e!r}")

        # 3. Sonuç işleme veya statik fallback
        if raw_reply is not None:
            body, _, fields = self._parse_meta(raw_reply, allowed)
            reply = clean_text(drop_mentor_talk(body), mentor_names, self.known_terms)
        else:
            fields = allowed[:2]
            reply = ("Şu an ayrıntılı cevap veremiyorum. Sorduklarına en yakın bölümler: "
                     + ", ".join(fields) + ".")
            source = "fallback"

        mentors = self._match_mentors(fields, req.mentors, mcards)
        if fields:
            main = fields[0]
            found = list(dict.fromkeys(m.field for m in mentors))
            button = 'aşağıdaki kartlardan "Mentorluk görüşmesi iste" ile görüşme isteyebilirsin.'
            if main in found:
                note = f"Platformda {', '.join(found)} alanında gönüllü mentorlar var; {button}"
            else:
                note = f"Şu an platformda {main} alanında gönüllü mentor yok."
                if found:
                    note += f" {', '.join(found)} alanındaki mentorlarla konuşmak istersen {button}"
                else:
                    mentors = self._nearby_mentors(fields, req.mentors, mcards)
                    if mentors:
                        near = ", ".join(dict.fromkeys(m.field for m in mentors))
                        note += f" Yakın alanlardan ({near}) {button}"
            reply = f"{reply}\n\n{note}".strip()

        return MentorChatResponse(
            reply=reply,
            suggestedFields=fields,
            suggestedMentors=mentors,
            source=source,
            latencyMs=int((time.time() - t0) * 1000),
        )

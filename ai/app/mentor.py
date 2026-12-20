"""Kariyer mentorlu?u ve e?itim rehberli?i sohbeti (/mentor/chat).

Ak??:
1. ??rencinin mesajlar? + ilgi alanlar? ile en yak?n 4 b?l?m kart? bulunur (bge-m3 RAG).
2. Birincil LLM olarak Gemini (google_search grounding a??k) ?al???r -> source: "gemini".
3. Gemini hata verirse veya kota dolarsa yerel qwen3:8b devreye girer -> source: "llm".
4. ?kisi de ?al??mazsa g?venli yedek cevap d?ner -> source: "fallback".
5. ?nerilen b?l?mlere uyan mentorlar yerelde bge-m3 embedding benzerli?iyle se?ilir.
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

SYSTEM_PROMPT = """Sen g?n?ll?l?k temelli bir e?itim platformunda ortaokul ve lise ??rencilerine b?l?m/kariyer se?iminde ve s?nava haz?rl?kta yol g?steren, s?cak ve samimi bir rehber asistans?n.

Kurallar:
- T?rk?e, ak?c?, te?vik edici ve anla??l?r yaz. ??renciye "sen" diye hitap et.
- Markdown kullanabilirsin (ba?l?klar, madde i?aretleri, kal?n metin).
- Uzunluk s?n?r? yok: ?al??ma program? veya detayl? kar??la?t?rma istenirse g?nlere ve saatlere b?l?nm??, uygulanabilir ve kapsaml? bir plan yaz.
- Hi?bir ki?i ad? (?r. Ay?e, Mehmet vb.) yazma.
- Mentorlardan H?? bahsetme ve mentor ?nerme; platformdaki mentor bilgisini sistem cevab?n sonuna kendisi ekler.
- G?r??me ayarlayamaz, kimseyi y?nlendiremez, randevu olu?turamazs?n; b?yle bir vaat verme.
- Maa?, ?cret veya kazan? sorulursa: g?ncel verilerden yararlanarak yakla??k bir ayl?k net TL aral??? ver, tarihini veya kayna??n? belirt ve bu rakamlar?n y?la, ?ehre, sekt?re ve deneyime g?re de?i?ti?ini, kesin olmad???n? a??k?a s?yle.
- B?l?m bilgileri ?ncelikli kayna??nd?r, ancak genel e?itim/s?nav/meslek bilgini de kullanabilirsin. Taban puan ve s?ralamalar?n y?ldan y?la de?i?ti?ini belirt ve Y?K Atlas'? i?aret et.
- Karar? ??renci verir: dayatma yapma, se?enekleri ve art?/eksilerini a??kla.

Cevab?n?n EN SONUNA, ayr? bir sat?r olarak yaln?zca ?u etiket sat?r?n? ekle (ba?ka hi?bir ?ey ekleme):
META: {"intent": "bolum_kariyer|ders_calisma|diger", "suggestedFields": ["B?l?m 1", "B?l?m 2"]}

Etiket kurallar?:
- intent "bolum_kariyer": b?l?m, meslek, ?niversite tercihi veya alan kar??la?t?rmas?.
- intent "ders_calisma": s?nav haz?rl???, ?al??ma program?, konu/ders ?al??ma y?ntemi.
- intent "diger": e?itimle ilgili di?er sorular.
- suggestedFields: YALNIZCA intent "bolum_kariyer" ise ve ??renci ilgi alan?/b?l?m belirttiyse, a?a??da verilen b?l?m kartlar? listesinden en uygun 0-3 b?l?m ad?n? birebir yaz. Di?er durumlarda [] b?rak."""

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
        return (f"### {c['name']} (puan t?r? {c['scoreType']}, {c['years']} y?l)\n"
                f"Neler okunur: {c['studies']}\n?? alanlar?: {c['careers']}\n"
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
            profile.append(f"{req.student.grade}. s?n?f")
        if req.student.level:
            profile.append(req.student.level)
        if interests:
            profile.append(f"ilgi alanlar?: {interests}")

        mcards = self._mentor_cards(req.mentors)
        system = (SYSTEM_PROMPT
                  + "\n\n??renci (kimlik gizli): " + (", ".join(profile) or "bilgi yok")
                  + "\n\n?zinli B?l?m Kartlar? (" + ", ".join(allowed) + "):\n"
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

        # 1. ?ncelik: Gemini + Google Search Grounding
        try:
            raw_reply = generate_mentor_reply(system_prompt=system, contents=chat_history, use_search=False)
            source = "gemini"
        except Exception as e:
            print(f"[mentor] Gemini hatas?, yerel qwen3:8b yede?ine ge?iliyor: {e!r}")

        # 2. Yedek: Yerel Ollama qwen3:8b
        if raw_reply is None:
            try:
                ollama_msgs = [{"role": "system", "content": system}] + chat_history
                r = chat(model=LLM_MODEL, messages=ollama_msgs, think=False, keep_alive=-1, options=LLM_OPTIONS)
                raw_reply = r.message.content
                source = "llm"
            except Exception as e:
                print(f"[mentor] Ollama hatas?, fallback cevaba d???l?yor: {e!r}")

        # 3. Sonu? i?leme veya statik fallback
        if raw_reply is not None:
            body, _, fields = self._parse_meta(raw_reply, allowed)
            reply = clean_text(drop_mentor_talk(body), mentor_names, self.known_terms)
        else:
            fields = allowed[:2]
            reply = ("?u an ayr?nt?l? cevap veremiyorum. Sorduklar?na en yak?n b?l?mler: "
                     + ", ".join(fields) + ".")
            source = "fallback"

        mentors = self._match_mentors(fields, req.mentors, mcards)
        if fields:
            main = fields[0]
            found = list(dict.fromkeys(m.field for m in mentors))
            button = 'a?a??daki kartlardan "Mentorluk g?r??mesi iste" ile g?r??me isteyebilirsin.'
            if main in found:
                note = f"Platformda {', '.join(found)} alan?nda g?n?ll? mentorlar var; {button}"
            else:
                note = f"?u an platformda {main} alan?nda g?n?ll? mentor yok."
                if found:
                    note += f" {', '.join(found)} alan?ndaki mentorlarla konu?mak istersen {button}"
                else:
                    mentors = self._nearby_mentors(fields, req.mentors, mcards)
                    if mentors:
                        near = ", ".join(dict.fromkeys(m.field for m in mentors))
                        note += f" Yak?n alanlardan ({near}) {button}"
            reply = f"{reply}\n\n{note}".strip()

        return MentorChatResponse(
            reply=reply,
            suggestedFields=fields,
            suggestedMentors=mentors,
            source=source,
            latencyMs=int((time.time() - t0) * 1000),
        )

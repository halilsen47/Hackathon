"""Mentor cevaplar?n?n kod taraf?nda temizlenmesi.

- Ki?i ad? ge?en y?nlendirmeler ve "@Ad" bahsetmeleri ??kar?l?r (sahte mentor ismi engeli).
- Maa? filtresi kald?r?lm??t?r (Gemini Google Search grounding ile kaynakl? aral?k verir).
- Markdown bi?imlendirmesi ve sat?r sonlar? korunur (frontend render eder).
"""

from __future__ import annotations
import re

TR_NAMES = set("""
ahmet mehmet mustafa ali h?seyin hasan ibrahim ismail osman yusuf murat ?mer ramazan halil s?leyman
abdullah mahmut recep salih fatih kadir emre hakan burak serkan onur volkan erkan cem kerem mert berk
emir eren efe arda kaan enes furkan o?uz o?uzhan tolga tuncay u?ur yasin yavuz yi?it batuhan berkay
alperen alp selim sinan serdar orhan kemal erol levent tamer metin cengiz g?khan ?zkan halit cihan
emin r?za tar?k taha hamza bilal ozan an?l berat baran ?a?an ?a?r? doruk ege tuna utku
ay?e fatma emine hatice zeynep elif meryem ?erife zehra sultan hanife merve ?zlem yasemin esra
b??ra ebru gamze tu?ba derya selin sena ezgi irem gizem buse ceren cansu dilara damla duygu
eda el?in esin g?l g?l?en hande hilal ilknur k?bra melek melike nazl? neslihan nihan p?nar
seda sevda sibel song?l ?eyma tuba t?lay ?mran yeliz zerrin asl? aylin ayla berna beyza bet?l
burcu ceyda dilek ecem ela eyl?l hazal ilayda ipek leyla lale mine nil nisa rabia sude ?ule
tu??e y?ld?z zuhal ?yk? defne asya azra ecrin nehir mira eva
""".split())

_LINE_SPLIT = re.compile(r"(\n+)")
_SENTENCE = re.compile(r"[^.!?\n]+(?:[.!?]+|$)")
_MENTION = re.compile(r"(^|\s)@\w")
_FAKE_ACTION = re.compile(
    r"(y?nlendir(eyim|iyorum|ece?im)|g?r??ebiliriz|g?r??elim|ayarla(yay?m|yaca??m|d?m)|ba?la(yay?m|yaca??m|d?m)|"
    r"randevu(nu|n)? (olu?tur|al)(d?m|aca??m|ay?m)|l?tfen bekle|g?r??me(yi|n)? (ayarla|olu?tur|ba?lat)(d?m|aca??m|ay?m))"
)

EMPTY_NOTE = "Sana yard?mc? olmak isterim. Hangi b?l?mler ya da dersler ilgini ?ekiyor?"


def tr_lower(s: str) -> str:
    return s.replace("I", "?").replace("?", "i").lower()


def _words(sent: str) -> list[str]:
    return [w.strip(".,!?;:()\"'*??@#") for w in sent.split()]


def _has_name(sent: str, names: set[str]) -> bool:
    if _MENTION.search(sent):
        return True
    for w in _words(sent):
        base = re.split(r"['?]", w)[0]
        if base[:1].isupper() and tr_lower(base) in names:
            return True
    return False


def clean_text(text: str, mentor_names: list[str] | None = None, known_terms: set[str] | None = None,
               add_notes: bool = True) -> str:
    names = TR_NAMES | {tr_lower(n) for n in (mentor_names or []) if n and len(n) > 2}
    out_parts: list[str] = []

    for chunk in _LINE_SPLIT.split(text):
        if not chunk:
            continue
        if chunk.startswith("\n"):
            out_parts.append(chunk)
            continue
        kept = []
        for sent in _SENTENCE.findall(chunk):
            if not sent.strip():
                continue
            if _has_name(sent, names):
                continue
            if _FAKE_ACTION.search(tr_lower(sent)):
                continue
            kept.append(sent.strip())
        if kept:
            out_parts.append(" ".join(kept))

    out = "".join(out_parts)
    out = re.sub(r"\n{3,}", "\n\n", out).strip()
    if add_notes and not out:
        out = EMPTY_NOTE
    return out


_MENTOR_TALK = re.compile(r"(mentor|dan??man|verebilirler|olabilirler|yard?mc? olurlar|uzmanlarla|uzman biri)")


def drop_mentor_talk(text: str) -> str:
    out_parts: list[str] = []
    for chunk in _LINE_SPLIT.split(text):
        if not chunk:
            continue
        if chunk.startswith("\n"):
            out_parts.append(chunk)
            continue
        kept = [x.strip() for x in _SENTENCE.findall(chunk) if x.strip() and not _MENTOR_TALK.search(tr_lower(x))]
        if kept:
            out_parts.append(" ".join(kept))
    return re.sub(r"\n{3,}", "\n\n", "".join(out_parts)).strip()

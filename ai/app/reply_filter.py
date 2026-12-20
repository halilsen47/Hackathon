"""Mentor cevaplarının kod tarafında temizlenmesi.

- Kişi adı geçen yönlendirmeler ve "@Ad" bahsetmeleri çıkarılır (sahte mentor ismi engeli).
- Maaş filtresi kaldırılmıştır (Gemini Google Search grounding ile kaynaklı aralık verir).
- Markdown biçimlendirmesi ve satır sonları korunur (frontend render eder).
"""

from __future__ import annotations
import re

TR_NAMES = set("""
ahmet mehmet mustafa ali hüseyin hasan ibrahim ismail osman yusuf murat ömer ramazan halil süleyman
abdullah mahmut recep salih fatih kadir emre hakan burak serkan onur volkan erkan cem kerem mert berk
emir eren efe arda kaan enes furkan oğuz oğuzhan tolga tuncay uğur yasin yavuz yiğit batuhan berkay
alperen alp selim sinan serdar orhan kemal erol levent tamer metin cengiz gökhan özkan halit cihan
emin rıza tarık taha hamza bilal ozan anıl berat baran çağan çağrı doruk ege tuna utku
ayşe fatma emine hatice zeynep elif meryem şerife zehra sultan hanife merve özlem yasemin esra
büşra ebru gamze tuğba derya selin sena ezgi irem gizem buse ceren cansu dilara damla duygu
eda elçin esin gül gülşen hande hilal ilknur kübra melek melike nazlı neslihan nihan pınar
seda sevda sibel songül şeyma tuba tülay ümran yeliz zerrin aslı aylin ayla berna beyza betül
burcu ceyda dilek ecem ela eylül hazal ilayda ipek leyla lale mine nil nisa rabia sude şule
tuğçe yıldız zuhal öykü defne asya azra ecrin nehir mira eva
""".split())

_LINE_SPLIT = re.compile(r"(\n+)")
_SENTENCE = re.compile(r"[^.!?\n]+(?:[.!?]+|$)")
_MENTION = re.compile(r"(^|\s)@\w")
_FAKE_ACTION = re.compile(
    r"(yönlendir(eyim|iyorum|eceğim)|görüşebiliriz|görüşelim|ayarla(yayım|yacağım|dım)|bağla(yayım|yacağım|dım)|"
    r"randevu(nu|n)? (oluştur|al)(dım|acağım|ayım)|lütfen bekle|görüşme(yi|n)? (ayarla|oluştur|başlat)(dım|acağım|ayım))"
)

EMPTY_NOTE = "Sana yardımcı olmak isterim. Hangi bölümler ya da dersler ilgini çekiyor?"


def tr_lower(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def _words(sent: str) -> list[str]:
    return [w.strip(".,!?;:()\"'*’‘@#") for w in sent.split()]


def _has_name(sent: str, names: set[str]) -> bool:
    if _MENTION.search(sent):
        return True
    for w in _words(sent):
        base = re.split(r"['’]", w)[0]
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


_MENTOR_TALK = re.compile(r"(mentor|danışman|verebilirler|olabilirler|yardımcı olurlar|uzmanlarla|uzman biri)")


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

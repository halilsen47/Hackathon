"""Mentor cevaplarının kod tarafında temizlenmesi (model kurala uymasa bile).

Neden: model mentor listesini görmez, yine de "Ayşe veya Mehmet ile görüşebilirsin" gibi uydurma adlar
ve "4000-6000 TL" gibi uydurma maaşlar yazabiliyor. Bir kez yazınca sohbet geçmişinden kopyalayıp
tekrar ediyor. Bu yüzden hem cevap hem de modele geri giden geçmiş temizlenir.

Çıkarılan cümleler:
- kişi adı geçenler: istekteki mentor adları, yaygın Türkçe adlar, kalın yazılmış (**Ad**) kısa ifadeler
- para/ücret içerenler: rakam + TL/lira/₺/maaş/ücret/kazanç
- "@Ad" bahsetmeleri ve modelin yapamayacağı işleri vaat ettiği cümleler ("seni yönlendireyim", "lütfen bekle")
Kalan metinden markdown işaretleri (**, #, madde) temizlenir.
"""

from __future__ import annotations

import re

# Yaygın Türkçe adlar. Sıradan kelime de olan adlar (deniz, umut, barış, can, güneş, bahar, doğa,
# yağmur, ümit, nur, su, ay, sevgi, özgür...) bilerek yok: "deniz basıncı", "umut verici" silinmesin.
TR_NAMES = set("""
ahmet mehmet mustafa ali hüseyin hasan ibrahim ismail osman yusuf murat ömer ramazan halil süleyman
abdullah mahmut recep salih fatih kadir emre hakan burak serkan onur volkan erkan cem kerem mert berk
emir eren efe arda kaan enes furkan oğuz oğuzhan tolga tuncay uğur yasin yavuz yiğit batuhan berkay
alperen alp selim sinan serdar orhan kemal erol levent tamer metin cengiz gökhan özkan halit cihan
emin rıza tarık taha hamza bilal kaan ozan anıl berat baran çağan çağrı doruk ege tuna utku
ayşe fatma emine hatice zeynep elif meryem şerife zehra sultan hanife merve özlem yasemin esra
büşra ebru gamze tuğba derya selin sena ezgi irem gizem buse ceren cansu dilara damla duygu
ebru eda elçin esin gül gülşen hande hilal ilknur kübra melek melike nazlı neslihan nihan pınar
seda sevda sibel songül şeyma tuba tülay ümran yeliz zerrin aslı aylin ayla berna beyza betül
burcu ceyda dilek ecem ela eylül hazal ilayda ipek leyla lale mine nil nisa rabia sude şule
tuğçe yıldız zuhal öykü defne asya azra ecrin nehir mira eva
""".split())

_SENTENCE = re.compile(r"[^.!?\n]+(?:[.!?]+|(?=\n)|$)")
_BOLD = re.compile(r"\*\*([^*]+)\*\*")
_MONEY = re.compile(
    r"(\d[\d.,]*\s*(?:-|–|ile)?\s*\d*[\d.,]*\s*(?:bin\s*)?(?:tl|₺|lira|dolar|euro|avro|\$))"
    r"|(?:(?:maaş|ücret|kazanç|kazan|gelir|aylık)\w*\D{0,40}\d)"
    r"|(?:\d[\d.,]*\D{0,40}(?:maaş|ücret|kazanç|kazan|gelir)\w*)",
)
SALARY_NOTE = ("Maaş ve kazanç konusunda kesin bilgim yok; bunu bu alanda çalışan bir mentora sorabilirsin.")
ACTION_NOTE = ("Bir mentorla görüşmek istersen aşağıdaki kartlardan \"Mentorluk görüşmesi iste\" "
               "düğmesini kullanabilirsin.")
EMPTY_NOTE = "Sana yardımcı olmak isterim. Hangi bölümler ya da alanlar ilgini çekiyor?"


def tr_lower(s: str) -> str:
    """Türkçe küçük harf: Python'ın lower()'ı 'İ' harfini bozar."""
    return s.replace("I", "ı").replace("İ", "i").lower()


def _words(sent: str) -> list[str]:
    return [w.strip(".,!?;:()\"'*’‘@#") for w in sent.split()]


_MENTION = re.compile(r"(^|\s)@\w")
# Modelin yapamayacağı işleri vaat ettiği cümleler (görüşme ayarlama, yönlendirme, bekletme)
_FAKE_ACTION = re.compile(
    r"(yönlendir(eyim|iyorum|eceğim)|görüşebiliriz|görüşelim|ayarla(yayım|yacağım|dım)|bağla(yayım|yacağım|dım)|"
    r"randevu(nu|n)? (oluştur|al)(dım|acağım|ayım)|lütfen bekle|görüşme(yi|n)? (ayarla|oluştur|başlat)(dım|acağım|ayım))"
)


def _has_name(sent: str, names: set[str], known_terms: set[str]) -> bool:
    if _MENTION.search(sent):  # @Tuba gibi bahsetmeler
        return True
    for b in _BOLD.findall(sent):  # **Ayşe** gibi kalın kısa özel ad
        t = tr_lower(b.strip())
        ws = b.split()
        if t and t not in known_terms and len(ws) <= 2 and all(w[:1].isupper() for w in ws) \
                and not any(t in k for k in known_terms):
            return True
    for w in _words(sent):
        base = re.split(r"['’]", w)[0]  # Ayşe'yle, Mehmet'e
        if base[:1].isupper() and tr_lower(base) in names:
            return True
    return False


def has_money(sent: str) -> bool:
    return bool(_MONEY.search(tr_lower(sent)))


def clean_text(text: str, mentor_names: list[str] | None = None, known_terms: set[str] | None = None,
               add_notes: bool = True) -> str:
    """Kişi adı ve para içeren cümleleri çıkarır, markdown'ı temizler.

    add_notes=False: modele geri gönderilen geçmiş için (not eklenmez, boş kalabilir).
    """
    known = known_terms or set()
    names = TR_NAMES | {tr_lower(n) for n in (mentor_names or []) if n and len(n) > 2}
    kept, money_removed, action_removed = [], False, False
    for sent in _SENTENCE.findall(text):
        if not sent.strip():
            continue
        if has_money(sent):
            money_removed = True
            continue
        if _has_name(sent, names, known):
            continue
        if _FAKE_ACTION.search(tr_lower(sent)):
            action_removed = True
            continue
        sent = sent.strip()
        if sent[-1] not in ".!?":  # madde satırı gibi noktasız satırlar birleşince okunur kalsın
            sent += "."
        kept.append(sent)
    out = " ".join(kept)
    out = re.sub(r"[*_#`]+", "", out)
    out = re.sub(r"(^|\s)[-•]\s+", r"\1", out)
    out = re.sub(r"\s{2,}", " ", out).strip()
    if add_notes:
        if money_removed:
            out = f"{out} {SALARY_NOTE}".strip()
        if action_removed:
            out = f"{out} {ACTION_NOTE}".strip()
        if not out:
            out = EMPTY_NOTE
    return out

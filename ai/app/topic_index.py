"""Müfredat konu indeksi: embedding üretme, kaydetme, yükleme ve arama.

Kurallar (proje genelinde):
- Embedding modeli bge-m3, CPU'da çalışır (num_gpu=0); GPU qwen3:8b'ye kalır.
- Konu listesi shared/curriculum.json'dan okunur; 'code' backend ile ortak anahtardır.
"""

from __future__ import annotations

import hashlib
import json
import os
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from ollama import embed

AI_DIR = Path(__file__).resolve().parents[1]          # .../Hackathon/ai
REPO_DIR = AI_DIR.parent                              # .../Hackathon
CURRICULUM_PATH = Path(os.getenv("CURRICULUM_PATH", REPO_DIR / "shared" / "curriculum.json"))
HINTS_PATH = AI_DIR / "data" / "topic_hints.json"
EMB_PATH = AI_DIR / "data" / "topic_emb.npy"
META_PATH = AI_DIR / "data" / "topic_emb_meta.json"

EMBED_MODEL = os.getenv("EMBED_MODEL", "bge-m3")
EMBED_OPTIONS = {"num_gpu": 0}  # embedding CPU'da

# Öğrenciler soruları sembollerle yazar; embedding modeli sembolleri iyi anlamaz.
SYMBOL_WORDS = {
    "√": " karekök ", "∛": " küpkök ", "²": " kare ", "³": " küp ", "^": " üssü ",
    "%": " yüzde ", "π": " pi ", "∫": " integral ", "∑": " toplam sembolü ",
    "≤": " küçük eşit eşitsizlik ", "≥": " büyük eşit eşitsizlik ", "≠": " eşit değil ",
    "∩": " kesişim küme ", "∪": " birleşim küme ", "∈": " elemanıdır küme ",
    "°": " derece açı ", "∠": " açı ", "△": " üçgen ", "⇒": " ise önerme ", "⇔": " ancak ve ancak önerme ",
}


def normalize_query(text: str) -> str:
    for sym, word in SYMBOL_WORDS.items():
        text = text.replace(sym, word)
    return " ".join(text.split())


@dataclass
class Topic:
    code: str
    level: str
    grade: int
    subject: str
    unit: str
    topic: str
    keywords: list[str]
    desc: str

    def embed_text(self) -> str:
        kw = ", ".join(self.keywords)
        return (
            f"{self.subject} {self.grade}. sınıf ({self.level}) - {self.unit}: {self.topic}. "
            f"{self.desc} Anahtar kelimeler: {kw}"
        )

    def short(self) -> dict:
        return {
            "code": self.code, "level": self.level, "grade": self.grade,
            "subject": self.subject, "unit": self.unit, "topic": self.topic,
        }


def load_topics() -> list[Topic]:
    topics_raw = json.loads(CURRICULUM_PATH.read_text(encoding="utf-8"))["topics"]
    hints = json.loads(HINTS_PATH.read_text(encoding="utf-8"))["hints"]
    topics = []
    for t in topics_raw:
        h = hints.get(t["code"], {})
        topics.append(Topic(
            code=t["code"], level=t["level"], grade=int(t["grade"]),
            subject=t["subject"], unit=t["unit"], topic=t["topic"],
            keywords=h.get("keywords", []), desc=h.get("desc", ""),
        ))
    return topics


def _source_hash(topics: list[Topic]) -> str:
    joined = "\n".join(f"{t.code}|{t.embed_text()}" for t in topics) + EMBED_MODEL
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()[:16]


def embed_texts(texts: list[str], batch: int = 16) -> np.ndarray:
    vecs = []
    for i in range(0, len(texts), batch):
        r = embed(model=EMBED_MODEL, input=texts[i:i + batch], keep_alive=-1, options=EMBED_OPTIONS)
        vecs.extend(r.embeddings)
    arr = np.asarray(vecs, dtype=np.float32)
    arr /= np.linalg.norm(arr, axis=1, keepdims=True) + 1e-12  # kosinüs için normalize
    return arr


_EMB_CACHE: "OrderedDict[str, np.ndarray]" = OrderedDict()
_EMB_CACHE_MAX = 5000


def embed_cached(texts: list[str]) -> np.ndarray:
    """Aynı metni bir kez embed eder (bölüm adları, gönüllü bio'ları). Anahtar: metnin özeti.

    Metin değişirse anahtar da değişir; eski kayıt en az kullanılan olarak zamanla düşer.
    """
    keys = [hashlib.sha256(t.encode("utf-8")).hexdigest() for t in texts]
    missing = list(dict.fromkeys(t for t, k in zip(texts, keys) if k not in _EMB_CACHE))
    if missing:
        for t, v in zip(missing, embed_texts(missing)):
            _EMB_CACHE[hashlib.sha256(t.encode("utf-8")).hexdigest()] = v
    out = []
    for k in keys:
        _EMB_CACHE.move_to_end(k)
        out.append(_EMB_CACHE[k])
    while len(_EMB_CACHE) > _EMB_CACHE_MAX:
        _EMB_CACHE.popitem(last=False)
    return np.asarray(out, dtype=np.float32).reshape(len(texts), -1)


def build_index() -> tuple[list[Topic], np.ndarray]:
    topics = load_topics()
    missing = [t.code for t in topics if not t.desc]
    if missing:
        print(f"Uyarı: topic_hints.json içinde ipucu olmayan konular: {missing}")
    emb = embed_texts([t.embed_text() for t in topics])
    np.save(EMB_PATH, emb)
    META_PATH.write_text(json.dumps({
        "model": EMBED_MODEL,
        "source_hash": _source_hash(topics),
        "codes": [t.code for t in topics],
        "dim": int(emb.shape[1]),
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    return topics, emb


class TopicIndex:
    """Servis açılışında bir kez yüklenir; müfredat değiştiyse kendini yeniden üretir."""

    def __init__(self) -> None:
        topics = load_topics()
        fresh = False
        if EMB_PATH.exists() and META_PATH.exists():
            meta = json.loads(META_PATH.read_text(encoding="utf-8"))
            fresh = meta.get("source_hash") == _source_hash(topics)
        if fresh:
            self.topics, self.emb = topics, np.load(EMB_PATH)
        else:
            print("Konu embedding'leri eski ya da yok, yeniden üretiliyor...")
            self.topics, self.emb = build_index()
        self.by_code = {t.code: t for t in self.topics}
        self.pos = {t.code: i for i, t in enumerate(self.topics)}

    def vector(self, code: str) -> np.ndarray | None:
        i = self.pos.get(code)
        return None if i is None else self.emb[i]

    def search(self, query: str, k: int = 10, grade: int | None = None,
               subject: str | None = None, level: str | None = None) -> list[tuple[Topic, float]]:
        """Soruya anlamca en yakın k konu.

        level verilirse yalnızca o kademe (backend sözleşmesi: kod aynı kademeden olmalı).
        grade verilirse adayların çoğu ±1 sınıftan, 2'si kademenin geri kalanından seçilir.
        """
        q = embed_texts([normalize_query(query)])[0]
        scores = self.emb @ q
        idx = list(range(len(self.topics)))
        if level:
            idx = [i for i in idx if self.topics[i].level.lower() == level.lower()]
        if subject:
            idx = [i for i in idx if self.topics[i].subject.lower() == subject.lower()]
        by_score = sorted(idx, key=lambda i: scores[i], reverse=True)
        if grade is not None and k >= 3:
            # Öğrenciler kendi sınıfından ±1 sorar ama geçmiş yılların konularını da sorabilir
            # (lisede YKS için 9. sınıf konuları gibi). Bu yüzden adayların çoğu yakın sınıflardan,
            # 2'si kademenin geri kalanından gelir; son kararı sınıf bilgisini gören LLM verir.
            near = [i for i in by_score if abs(self.topics[i].grade - grade) <= 1]
            far = [i for i in by_score if abs(self.topics[i].grade - grade) > 1]
            n_far = min(2 if k >= 5 else 1, len(far))
            picked = near[:k - n_far] + far[:n_far]
            picked += [i for i in by_score if i not in picked][:k - len(picked)]  # eksik kalırsa tamamla
            by_score = sorted(picked, key=lambda i: scores[i], reverse=True)
        ranked = by_score[:k]
        return [(self.topics[i], float(scores[i])) for i in ranked]

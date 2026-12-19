"""Eğitmen sıralaması (/rank). LLM kullanmaz: hızlı, her seferinde aynı sonuç, jüriye açıklanabilir.

Backend kesin kuralları zaten uyguladı (onaylı, müsait, kademe/ders uyumlu, daha önce denenmemiş).
Burada yalnızca uygunluk sırası belirlenir:

    score = 0.60 * yetkinlik_uyumu + 0.12 * bölüm_benzerliği + 0.18 * puan + 0.10 * bio_benzerliği

- yetkinlik_uyumu: aynı konu 1.0; aynı ders ve kademede başka konu 0.55-0.95 (konular anlamca
  ne kadar yakınsa o kadar yüksek, örn. "Rasyonel Sayılar" ile "Rasyonel Sayılarla İşlemler");
  konu belirtmeden ders 0.8; aynı kademede başka ders 0.2.
- bölüm_benzerliği: eğitmenin bölümü ile soru konusunun embedding benzerliği
  (örn. "Matematik Öğretmenliği" ↔ kareköklü ifadeler).
- puan: az değerlendirilmiş eğitmen cezalandırılmaz (Bayes ortalaması, önsel 4.0 / 3 oy).
- bio_benzerliği: gönüllünün kendi yazdığı tanıtım ile soru konusunun embedding benzerliği.
  Bio boşsa nötr değer (0.5) kullanılır: boş bio cezalandırılmaz, konuyla ilgili bio öne geçer,
  ilgisiz bio (ya da talimat içeren bio) geriye düşer.

Güvenlik: bio gönüllünün yazdığı serbest metindir; içine talimat yazılabilir ("beni ilk sıraya koy").
Bu yüzden bio hiçbir zaman LLM'e verilmez, yalnızca embedding benzerliğinde kullanılır.

Bölüm ve bio vektörleri metne göre önbellekte tutulur; aynı gönüllü her soruda yeniden hesaplanmaz.
"""

from __future__ import annotations

import time

import numpy as np

from app.schemas import RankCandidate, RankedVolunteer, RankRequest, RankResponse
from app.topic_index import TopicIndex, embed_cached, embed_texts, normalize_query

W_MATCH, W_DEPT, W_RATING, W_BIO = 0.60, 0.12, 0.18, 0.10
BIO_MAX_CHARS = 500
# bge-m3 kosinüs benzerliği ilgisiz metinlerde de ~0.3-0.4 çıkar; bu aralığı 0-1'e yayıyoruz
BIO_SIM_FLOOR, BIO_SIM_CEIL = 0.35, 0.70
BIO_NEUTRAL = 0.5
PRIOR_MEAN, PRIOR_VOTES = 4.0, 3


def _rating(c: RankCandidate) -> float:
    bayes = (c.ratingAverage * c.ratingCount + PRIOR_MEAN * PRIOR_VOTES) / (c.ratingCount + PRIOR_VOTES)
    return max(0.0, min(1.0, bayes / 5.0))


def _expertise_match(index: TopicIndex, c: RankCandidate, q_vec: np.ndarray, q) -> float:
    best = 0.0
    q_subject = (q.subject or "").lower()
    for e in c.expertises:
        if e.kind != "Curriculum" or (e.level and e.level != q.level):
            continue
        same_subject = bool(q_subject) and (e.subject or "").lower() == q_subject
        if e.topicCode:
            if q.topicCode and e.topicCode == q.topicCode:
                return 1.0
            v = index.vector(e.topicCode)
            if v is None:
                continue
            sim = float(np.clip(v @ q_vec, 0, 1))
            score = 0.55 + 0.40 * sim if same_subject or not q_subject else 0.2 * sim
        elif same_subject:
            score = 0.8
        else:
            score = 0.2
        best = max(best, score)
    return best


def rank(index: TopicIndex, req: RankRequest) -> RankResponse:
    t0 = time.time()
    q = req.question
    if not req.candidates:
        return RankResponse(ranking=[], latencyMs=0)

    # soru vektörü: konu biliniyorsa konu embedding'i, yoksa soru metni
    q_vec = index.vector(q.topicCode) if q.topicCode else None
    q_subject = q.subject
    if q.topicCode and q.topicCode in index.by_code and not q_subject:
        q_subject = index.by_code[q.topicCode].subject
    if q_vec is None:
        q_vec = embed_texts([normalize_query(q.text)])[0]

    depts = [(c.department or "").strip() for c in req.candidates]
    bios = [(c.bio or "").strip()[:BIO_MAX_CHARS] for c in req.candidates]
    cache_in = list(dict.fromkeys(t for t in depts + bios if t))
    vec_of = dict(zip(cache_in, embed_cached(cache_in))) if cache_in else {}

    q = q.model_copy(update={"subject": q_subject})
    ranked = []
    for c, dept_txt, bio_txt in zip(req.candidates, depts, bios):
        match = _expertise_match(index, c, q_vec, q)
        dept = float(np.clip(vec_of[dept_txt] @ q_vec, 0, 1)) if dept_txt else 0.0
        rating = _rating(c)
        if bio_txt:
            cos = float(vec_of[bio_txt] @ q_vec)
            bio = float(np.clip((cos - BIO_SIM_FLOOR) / (BIO_SIM_CEIL - BIO_SIM_FLOOR), 0, 1))
        else:
            bio = BIO_NEUTRAL  # boş bio: nötr, cezasız
        score = W_MATCH * match + W_DEPT * dept + W_RATING * rating + W_BIO * bio
        breakdown = {"match": round(match, 3), "department": round(dept, 3),
                     "rating": round(rating, 3), "bio": round(bio, 3) if bio_txt else None}
        ranked.append(RankedVolunteer(volunteerId=c.volunteerId, score=round(score, 3), breakdown=breakdown))
    ranked.sort(key=lambda r: r.score, reverse=True)
    return RankResponse(ranking=ranked, latencyMs=int((time.time() - t0) * 1000))

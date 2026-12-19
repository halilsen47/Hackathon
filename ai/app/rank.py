"""Eğitmen sıralaması (/rank). LLM kullanmaz: hızlı, her seferinde aynı sonuç, jüriye açıklanabilir.

Backend kesin kuralları zaten uyguladı (onaylı, müsait, kademe/ders uyumlu, daha önce denenmemiş).
Burada yalnızca uygunluk sırası belirlenir:

    score = 0.65 * yetkinlik_uyumu + 0.15 * bölüm_benzerliği + 0.20 * puan

- yetkinlik_uyumu: aynı konu 1.0; aynı ders ve kademede başka konu 0.55-0.95 (konular anlamca
  ne kadar yakınsa o kadar yüksek, örn. "Rasyonel Sayılar" ile "Rasyonel Sayılarla İşlemler");
  konu belirtmeden ders 0.8; aynı kademede başka ders 0.2.
- bölüm_benzerliği: eğitmenin bölümü ile soru konusunun embedding benzerliği
  (örn. "Matematik Öğretmenliği" ↔ kareköklü ifadeler).
- puan: az değerlendirilmiş eğitmen cezalandırılmaz (Bayes ortalaması, önsel 4.0 / 3 oy).
"""

from __future__ import annotations

import time

import numpy as np

from app.schemas import RankCandidate, RankedVolunteer, RankRequest, RankResponse
from app.topic_index import TopicIndex, embed_texts, normalize_query

W_MATCH, W_DEPT, W_RATING = 0.65, 0.15, 0.20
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
    texts = [] if q_vec is not None else [normalize_query(q.text)]
    depts = [c.department or "" for c in req.candidates]
    vecs = embed_texts(texts + depts)
    if q_vec is None:
        q_vec, dept_vecs = vecs[0], vecs[1:]
    else:
        dept_vecs = vecs

    q = q.model_copy(update={"subject": q_subject})
    ranked = []
    for c, dv in zip(req.candidates, dept_vecs):
        match = _expertise_match(index, c, q_vec, q)
        dept = float(np.clip(dv @ q_vec, 0, 1)) if c.department else 0.0
        rating = _rating(c)
        score = W_MATCH * match + W_DEPT * dept + W_RATING * rating
        ranked.append(RankedVolunteer(
            volunteerId=c.volunteerId,
            score=round(score, 3),
            breakdown={"match": round(match, 3), "department": round(dept, 3), "rating": round(rating, 3)},
        ))
    ranked.sort(key=lambda r: r.score, reverse=True)
    return RankResponse(ranking=ranked, latencyMs=int((time.time() - t0) * 1000))

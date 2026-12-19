"""Konu arama testi: örnek öğrenci sorularında doğru konu ilk 3'te mi?

Çalıştırma (ai klasöründe):
    python -m tests.test_search
"""

import time

from app.topic_index import TopicIndex
from tests.cases import CASES


idx = TopicIndex()
top1 = top3 = 0
total_t = 0.0
for q, grade, expected in CASES:
    t = time.time()
    res = idx.search(q, k=3, grade=grade)
    dt = time.time() - t
    total_t += dt
    codes = [tp.code for tp, _ in res]
    ok1, ok3 = codes[0] == expected, expected in codes
    top1 += ok1
    top3 += ok3
    mark = "✓" if ok1 else ("~" if ok3 else "✗")
    print(f"{mark} {q[:55]:55} -> {codes}  ({dt:.2f} sn)")

n = len(CASES)
print(f"\nİlk 1 doğruluk: {top1}/{n}   İlk 3 doğruluk: {top3}/{n}   Ortalama arama: {total_t / n:.2f} sn")

"""Konu analizi testi (arama + qwen3:8b). Servis açmadan doğrudan fonksiyonu çağırır.

Çalıştırma (ai klasöründe):
    python -m tests.test_analyze
"""

from app.analyze import analyze
from app.schemas import AnalyzeRequest
from app.topic_index import TopicIndex
from tests.cases import CASES

EXTRA = [
    # sınıfı bilinmeyen öğrenci
    ("türev alırken zincir kuralını anlamadım", None, "L12-MAT-03"),
    # müfredatta karşılığı olmayan soru -> needsClarification beklenir
    ("osmanlı devleti hangi yıl kuruldu", 9, None),
]

idx = TopicIndex()
ok = 0
total_ms = 0
cases = CASES + EXTRA
for q, grade, expected in cases:
    r = analyze(idx, AnalyzeRequest(text=q, grade=grade, level=None if grade else "Lise"))
    code = r.topicCode
    hit = (code == expected) if expected else r.needsClarification
    ok += hit
    total_ms += r.latencyMs
    print(f"{'✓' if hit else '✗'} {q[:45]:45} -> {code} zorluk={r.difficulty} güven={r.confidence} "
          f"sor={r.needsClarification} [{r.source}] {r.latencyMs} ms")

print(f"\nDoğru: {ok}/{len(cases)}   Ortalama süre: {total_ms / len(cases):.0f} ms")

"""Müfredat konularının embedding'lerini üretir.

Çalıştırma (ai klasöründe, .venv aktifken):
    python -m scripts.build_embeddings

Çıktı: data/topic_emb.npy ve data/topic_emb_meta.json (repoya eklenmez, her makinede üretilir).
"""

import time

from app.topic_index import EMB_PATH, build_index

t = time.time()
topics, emb = build_index()
print(f"{len(topics)} konu, vektör boyutu {emb.shape[1]}, süre {time.time() - t:.1f} sn")
print(f"Kaydedildi: {EMB_PATH}")

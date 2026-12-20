# EsitEgitim AI Service (FastAPI + Ollama)

Sözleşme: [`../docs/ai-contract.md`](../docs/ai-contract.md). Backend `Ai:Mode = "Http"` yapınca bu servisi çağırır.

## Kurulum (bir kere)

```bash
ollama pull qwen3:8b
ollama pull bge-m3
cd ai
python -m venv .venv
source .venv/Scripts/activate        # PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m scripts.build_embeddings   # isteğe bağlı: servis açılışta eksikse kendisi üretir
```

## Çalıştırma

```bash
uvicorn app.main:app --port 8000
```

"Hazır: 74 konu" yazınca hazır. Swagger: <http://localhost:8000/docs> (tarayıcıda açın).

## Endpoint'ler

| Endpoint | Ne yapar | Nasıl | Tipik süre |
|---|---|---|---|
| `GET /health` | Durum | | – |
| `POST /analyze` | Sorunun konusu, zorluğu, güveni | bge-m3 ile kademedeki en yakın 5 konu → qwen3:8b JSON şemasıyla seçer (kod uyduramaz) | 2–4 sn |
| `POST /rank` | Aday eğitmenleri sıralar | 0.60 yetkinlik uyumu + 0.12 bölüm + 0.18 puan + 0.10 bio benzerliği (LLM yok; bio LLM'e verilmez, boş bio nötr 0.5) | < 0.5 sn |
| `POST /mentor/chat` | Kariyer mentorluğu sohbeti (sözleşme 3. bölüm) | `data/department_cards.json` içinden en yakın 4 bölüm kartı (RAG) → qwen3:8b cevap yazar, 0-3 bölüm önerir; mentorlar embedding ile seçilir. Gönüllü metinleri LLM'e verilmez. Cevaptan ve geçmişten kişi adı/maaş rakamı içeren cümleler kodda çıkarılır (`app/reply_filter.py`); bölüm dışı sorularda (ör. çalışma planı) bölüm/mentor önerilmez. Modele yalnızca mentoru olan bölümlerin adları söylenir; önerilen bölümde mentor yoksa cevap bunu açıkça söyler ve yakın bölümlerin mentorları gösterilir (`MENTOR_NEAR_MIN_SIM`, varsayılan 0.6) | 6–15 sn |

Sözleşme alanlarına ek olarak bilgi amaçlı alanlar döner (`topic`, `alternatives`, `needsClarification`, `source`, `latencyMs`, `breakdown`); backend bunları yok sayar.

## Donanım kuralları (RTX 4050 6 GB)

- LLM GPU'da (`think=false`, `num_ctx=4096`, `temperature=0`), embedding CPU'da (`num_gpu=0`).
- İki model de `keep_alive=-1` ile bellekte kalır.

## Testler

```bash
python -m tests.test_search    # konu arama doğruluğu
python -m tests.test_analyze   # arama + LLM
python -m tests.test_rank      # eğitmen sıralaması (bio dahil)
python -m tests.test_mentor    # mentorluk sohbeti (Emre senaryosu, maaş sohbeti, kirli geçmiş)
python -m tests.test_reply_filter  # cevap temizleme (Ollama gerekmez)
```

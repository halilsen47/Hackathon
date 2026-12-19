# AI Service – Backend sözleşmesi

Servis: `http://localhost:8000` · Swagger: `http://localhost:8000/docs`
Alan adları **camelCase** (System.Text.Json varsayılanı). Konu kimliği her yerde `shared/curriculum.json` içindeki `code`.

## Çalıştırma

```bash
cd ai-service
source .venv/Scripts/activate      # PowerShell: .\.venv\Scripts\Activate.ps1
uvicorn app.main:app --port 8000
```

Ön koşul: Ollama açık, `qwen3:8b` ve `bge-m3` indirilmiş. İlk açılışta embedding'ler otomatik üretilir.

## GET /health

```json
{ "status": "ok", "topics": 74, "llm": "qwen3:8b" }
```

## POST /analyze

Anlık soru akışında `QuestionStatus.Analyzing` adımında çağrılır.

İstek:

```json
{
  "question": "√48 + √12 işleminin sonucu nedir",
  "grade": 8,
  "subject": null
}
```

| Alan | Tür | Zorunlu | Not |
|---|---|---|---|
| question | string (3–2000) | evet | Öğrencinin yazdığı soru |
| grade | int (1–12) | hayır | `StudentProfile.Grade`. Verilirse ±1 sınıf içinde aranır |
| subject | string | hayır | Öğrenci dersi kendisi seçtiyse, örn. `"Matematik"` |

Cevap:

```json
{
  "topic": {
    "code": "O8-MAT-03", "level": "Ortaokul", "grade": 8,
    "subject": "Matematik", "unit": "Sayılar ve İşlemler", "topic": "Kareköklü İfadeler"
  },
  "difficulty": 2,
  "confidence": 0.92,
  "needsClarification": false,
  "summary": "Kareköklü ifadelerle toplama yapılması isteniyor.",
  "alternatives": [
    { "code": "O8-MAT-03", "topic": "Kareköklü İfadeler", "similarity": 0.61 }
  ],
  "source": "llm",
  "latencyMs": 2100
}
```

| Alan | Backend ne yapar |
|---|---|
| topic.code | `VolunteerExpertise.TopicCode` ile eşleşen eğitmenleri aday listesine alır |
| difficulty | 1–5. Eşleştirmede ve eğitmene gösterilen kartta kullanılabilir |
| needsClarification | `true` ise öğrenciye "Bu soru hangi derse/konuya ait?" diye sorulur. `alternatives` seçenek olarak gösterilebilir |
| topic = null | Müfredat dışı soru. `needsClarification` her zaman `true` |
| summary | Çağrı kartında eğitmene gösterilecek tek cümle |
| source | `"llm"` normal; `"embedding"` LLM hata verdi, yedek sonuç (zorluk varsayılan 3) |

Hatalar: geçersiz istek `422`. Süre: tipik olarak 2–3 sn; backend tarafında **10 sn timeout** önerilir.

## Sırada (taslak, değişebilir)

- `POST /match` – aday eğitmen listesini sıralar (backend kesin kuralları uygular, AI anlamsal skor ekler)
- `POST /mentor/chat` – kariyer mentorluğu sohbeti
- `WS /caption` – canlı altyazı ve gecikme uyarısı

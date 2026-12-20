# Yapay Zeka Servisi Sözleşmesi (Backend ↔ AI)

Backend, yapay zeka servisini iki HTTP uç noktasıyla çağırır. Servis durumsuzdur (veritabanı tutmaz); ihtiyaç duyduğu her şey istekte gelir.

- Varsayılan adres: `http://127.0.0.1:8000/` (backend: `appsettings.json` → `Ai:BaseUrl`). `localhost` yazılmaz: Windows önce IPv6'yı dener, uvicorn yalnız IPv4 dinlediği için her çağrıda ~2 sn kaybedilir.
- Backend varsayılan olarak servisi çağırır (`Ai:Mode = "Http"`). `"Mock"` yapılırsa servis hiç çağrılmaz.
- Zaman aşımı 8 sn. Servis hata verir veya yetişemezse backend kendi basit kural tabanlı analizine düşer; akış durmaz.
- JSON alan adları camelCase, enum'lar metin: `"Ilkokul" | "Ortaokul" | "Lise"`, `"Curriculum" | "Mentorship"`.
- Konu kodları **`shared/curriculum.json`** dosyasından gelir. Servis bu dosyayı okumalı ve yalnızca oradaki kodları döndürmelidir.

---

## 1. `POST /analyze` — soru analizi

Öğrencinin sorusunun konusunu ve zorluğunu bulur.

**İstek**
```json
{
  "text": "Rasyonel sayılarda toplama işlemini anlamadım, -3/4 + 2/5 kaç eder?",
  "level": "Ortaokul",
  "grade": 7
}
```

**Cevap**
```json
{
  "topicCode": "O7-MAT-03",
  "difficulty": 2,
  "confidence": 0.82
}
```

| Alan | Kural |
|---|---|
| `topicCode` | `curriculum.json` içinde, **aynı `level`** için bir kod. Emin değilsen `null`. Geçersiz kod gelirse backend `null` sayar. |
| `difficulty` | 1 (kolay) – 5 (zor) |
| `confidence` | 0 – 1 |

Öneri: Önce öğrencinin kademesindeki konuları embedding benzerliğiyle daralt (ilk ~10), sonra LLM'e bu adaylar arasından JSON şemasıyla seçtir.

---

## 2. `POST /rank` — eğitmen sıralaması

Backend kesin kuralları zaten uygulamıştır: adaylar **onaylı, şu an müsait, kademe ve ders uyumlu** ve bu soru için daha önce denenmemiş eğitmenlerdir (en fazla 20). Servis yalnızca bunları uygunluğa göre sıralar.

**İstek**
```json
{
  "question": {
    "text": "Rasyonel sayılarda toplama işlemini anlamadım...",
    "topicCode": "O7-MAT-03",
    "subject": "Matematik",
    "level": "Ortaokul",
    "grade": 7,
    "difficulty": 2
  },
  "candidates": [
    {
      "volunteerId": "8f1c...-....",
      "department": "Matematik Öğretmenliği",
      "university": "ODTÜ",
      "ratingAverage": 4.6,
      "ratingCount": 12,
      "bio": "Matematik öğretmenliği 3. sınıf öğrencisiyim. LGS'ye hazırlanan öğrencilerle kesirler ve geometri çalışıyorum.",
      "expertises": [
        { "kind": "Curriculum", "level": "Ortaokul", "subject": "Matematik", "topicCode": "O7-MAT-02", "mentorshipField": null },
        { "kind": "Mentorship", "level": null, "subject": null, "topicCode": null, "mentorshipField": "Matematik Bölümü" }
      ]
    }
  ]
}
```

**Cevap**
```json
{
  "ranking": [
    { "volunteerId": "8f1c...-....", "score": 0.91 }
  ]
}
```

| Kural | |
|---|---|
| `score` | 0 – 1, büyük olan önce teklif edilir |
| Bilinmeyen `volunteerId` | yok sayılır |
| Listede olmayan aday | backend sona ekler (skor 0) |
| `bio` | Gönüllünün kendini anlattığı serbest metin; boş olabilir (`null`), en fazla 500 karakter |
| Sıra | Backend `score`'a göre kendisi de sıralar; cevaptaki sıra önemli değil |

Öneri skor: konu embedding benzerliği (soru ↔ eğitmen yetkinlikleri) + puan (`ratingAverage`, az değerlendirmede nötr kabul edin).

`bio` için öneri: bölümde olduğu gibi soru ile embedding benzerliği, düşük ağırlıkla (ör. 0.10); boşsa bileşen 0 olsun, aday cezalandırılmasın. **Bio'yu LLM komutuna koymayın:** metni gönüllü yazar ve içine talimat ekleyerek sıralamayı yönlendirmeye çalışabilir; embedding benzerliğinde bu risk yoktur. Embedding'i `volunteerId` + metne göre önbelleğe almak gecikmeyi düşük tutar.

---

## 3. `POST /mentor/chat` — kariyer mentorluğu sohbeti

Öğrencinin bölüm/kariyer sorusuna cevap verir, uygun bölümleri ve görüşebileceği gönüllü mentorları önerir. Backend sohbet geçmişini tutmaz; her istekte geçmişin tamamı (en fazla 20 mesaj, her biri en fazla 4000 karakter, son mesaj öğrencinin) gelir. Zaman aşımı **90 sn** (`Ai:MentorTimeoutSeconds`).

**İstek**
```json
{
  "student": { "level": "Lise", "grade": 11, "interests": "bilgisayar, oyun" },
  "messages": [
    { "role": "user", "content": "Bilgisayarları seviyorum, hangi bölümü okumalıyım?" },
    { "role": "assistant", "content": "Neleri yapmaktan hoşlanıyorsun?" },
    { "role": "user", "content": "Oyun yapmak istiyorum." }
  ],
  "mentors": [
    {
      "volunteerId": "8f1c...-....", "firstName": "Zeynep", "department": "Bilgisayar Mühendisliği",
      "university": "ODTÜ", "occupation": "Yazılım Mühendisi", "mentorshipFields": ["Bilgisayar Mühendisliği"],
      "ratingAverage": 4.8, "ratingCount": 6, "isAvailable": true
    }
  ]
}
```

**Cevap**
```json
{
  "reply": "Oyun geliştirmek istiyorsan bilgisayar mühendisliği ...",
  "suggestedFields": ["Bilgisayar Mühendisliği"],
  "suggestedMentors": [ { "volunteerId": "8f1c...-....", "field": "Bilgisayar Mühendisliği", "score": 0.82 } ],
  "source": "llm"
}
```

| Kural | |
|---|---|
| `mentors` | Onaylı, mentorluk alanı olan gönüllüler (en fazla 50, müsaitler ve yüksek puanlılar önce). Gönüllüden yalnızca **ad** (soyad yok), bölüm, üniversite, meslek, mentorluk alanları gider; e-posta gitmez |
| `suggestedMentors` | Yalnızca istekteki `mentors` listesinden; backend listede olmayanı ve tekrarı atar, en fazla 3'ünü gösterir |
| `suggestedFields` | En fazla 3 |
| `source` | `"llm"` veya `"fallback"` (servisin kendi yedeği). Servise ulaşılamazsa backend kendi cevabını `"backend"` ile döner |
| Güvenlik | Gönüllülerin yazdığı metinler (bio, mentorluk alanı) LLM komutuna konmaz; LLM'e giden tek dış metin öğrencinin mesajlarıdır. Öğrenci mesajı da talimat içerebilir: cevap yalnızca metin olarak gösterilir, hiçbir işlem tetiklemez |
| Yük | Ollama istekleri sırayla işler: sohbet sürerken gelen `/analyze` beklemeye düşebilir (8 sn'yi aşarsa backend yedek analize geçer) |

---

## Backend'in yedek (mock) davranışı

Servis kapalıyken backend şunları yapar (`backend/src/EsitEgitim.Infrastructure/Ai/AiClients.cs`):
- **analyze:** soru kelimelerini konu/ünite adlarıyla kök eşleştirmesi (ilk 5 harf) yaparak en iyi konuyu seçer.
- **rank:** `0.7 × yetkinlik uyumu (konu=1, ders=0.8, kademe=0.4) + 0.3 × puan/5`.
- **mentor/chat:** sabit "yapay zeka mentoru şu an yanıt veremiyor" cevabı + öğrencinin son mesajları/ilgi alanlarıyla mentorluk alanı veya bölümü kelime olarak eşleşen en fazla 3 mentor (`source: "backend"`).

Servisinizin sonuçları bundan iyi olmalı; karşılaştırma için aynı soru setini iki modda da deneyebilirsiniz.

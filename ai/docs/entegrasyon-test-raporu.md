# Yapay Zeka Entegrasyon Testi Raporu

**Tarih:** 19 Aralık 2026 · **Hazırlayan:** Helin (yapay zeka) · **Test belgesi:** [`docs/ai-integration-test.md`](../../docs/ai-integration-test.md)

## Özet

Backend, gerçek yapay zeka servisiyle (Ollama + qwen3:8b + bge-m3) uçtan uca test edildi.

| | 1. tur | 2. tur (düzeltme sonrası) |
|---|---|---|
| Backend yapay zeka sonucunu kullandı | 6 / 6 | **6 / 6** |
| Doğru konu | 4 / 6 | **6 / 6** |
| Servis cevap süresi (`/analyze`) | 2,2 – 2,5 sn | **2,0 – 2,4 sn** |
| Backend'de soru gönderme süresi (analyze + rank) | 2,0 – 2,5 sn | 2,0 – 2,3 sn |
| Yedeğe düşen istek (`embedding` / backend mock) | 0 | 0 |

**Sonuç:** Entegrasyon sorunsuz çalışıyor. Zaman aşımı 8 sn, en yavaş cevap 2,4 sn sürdü. Backend hiçbir istekte kendi yedek analizine düşmedi.

## Test ortamı

| Bileşen | Sürüm / ayar |
|---|---|
| Bilgisayar | RTX 4050 Laptop GPU (6 GB VRAM) |
| LLM | `qwen3:8b`, düşünme modu kapalı (`think=false`), `temperature=0`, `num_ctx=4096`. Yaklaşık %70'i GPU'da, %30'u CPU'da çalışıyor |
| Embedding | `bge-m3`, CPU'da (`num_gpu=0`), böylece GPU LLM'e kalıyor |
| Modellerin bellekte kalması | `keep_alive=-1`: ilk istekte model yükleme beklemesi yok |
| Backend | .NET 9, LocalDB, `Ai:Mode = Http`, `Ai:BaseUrl = http://127.0.0.1:8000/`, zaman aşımı 8 sn |
| Test scripti | `backend/tools/ai-smoke.ps1` (6 soru: ortaokul matematik, lise matematik ve fizik) |

## 1. tur: kaçırılan iki soru ve nedenleri

| Soru | Beklenen | Bulunan | Neden |
|---|---|---|---|
| "Bir işi 3 işçi 12 günde bitiriyorsa 4 işçi kaç günde bitirir?" (7. sınıf) | O7-MAT-05 Oran ve Orantı | O7-MAT-01 Tam Sayılar | Konunun anahtar kelimelerinde "işçi problemi", "kaç günde bitirir" gibi problem kalıpları yoktu. |
| "Sürtünmesiz yüzeyde 5 kg kütleli cisme 20 N kuvvet uygulanırsa ivmesi ne olur?" (12. sınıf) | L11-FIZ-01 Newton'un Hareket Yasaları | L12-MAT-03 Türev | (1) Arama yalnızca öğrencinin sınıfının ±1 yakınına bakıyordu. Lise öğrencileri YKS için alt sınıf konularını da sorar, bu kural fazla katıydı. (2) Konunun anahtar kelimelerinde "kütle", "ivme", "F = m·a" yoktu. |

## Yapılan düzeltmeler (yalnızca `ai/` klasöründe)

1. **Sınıf süzgeci yumuşatıldı** (`ai/app/topic_index.py`). LLM'e giden 5 aday konunun 3'ü öğrencinin sınıfına yakın (±1), 2'si kademenin geri kalanından seçiliyor. Son kararı öğrencinin sınıfını da gören LLM veriyor. Kademe kuralı değişmedi: dönen kod her zaman öğrencinin kademesinden.
2. **Anahtar kelimeler eklendi** (`ai/data/topic_hints.json`). Oran-orantıya işçi-gün ve birim fiyat problemleri, Newton yasalarına kütle-kuvvet-ivme ifadeleri eklendi.
3. **Duman testinin 6 sorusu kendi test setimize eklendi** (`ai/tests/cases.py`). Test seti 21 soruya çıktı, bundan sonraki her değişiklikte bu sorular da kontrol ediliyor.

## 2. tur sonucu

```
Ogrenci Beklenen   YapayZeka  Backend    Konu                        Zorluk Guven Kaynak YzMs BackendMs BackendYzKullandi Dogru
elif    O7-MAT-03  O7-MAT-03  O7-MAT-03  Rasyonel Sayılarla İşlemler      3  0.95 llm    2237      1986              True  True
elif    O7-MAT-05  O7-MAT-05  O7-MAT-05  Oran ve Orantı                   3  0.95 llm    2074      2070              True  True
elif    O7-MAT-06  O7-MAT-06  O7-MAT-06  Yüzdeler                         3  0.95 llm    2033      2021              True  True
emre    L12-MAT-03 L12-MAT-03 L12-MAT-03 Türev                            3  0.95 llm    2365      2294              True  True
emre    L12-MAT-01 L12-MAT-01 L12-MAT-01 Logaritma                        3  0.95 llm    2074      2027              True  True
emre    L11-FIZ-01 L11-FIZ-01 L11-FIZ-01 Newton'un Hareket Yasaları       3  0.95 llm    2100      2088              True  True

Backend yapay zeka sonucunu kullandi: 6 / 6   Dogru konu: 6 / 6
```

## Bilinen sınırlar

| Konu | Etkisi | Plan |
|---|---|---|
| **Zorluk ve güven ayırt edici değil.** Bütün sorularda zorluk 3, güven 0,95 çıktı. | Eşleştirmeyi etkilemiyor (konu kodu doğru). Ama "zorluk analizi" tanıtımda gösterilecekse zayıf kalır. | Modele örneklerle bir zorluk ölçeği tanımlanacak. |
| **Ollama istekleri sırayla işliyor.** | Aynı anda birden çok öğrenci soru gönderirse sonrakiler bekler. Üst üste 3–4 soru 8 sn'yi aşabilir ve backend yedeğe düşer. | Tanıtımda sorun değil. Gerekirse `OLLAMA_NUM_PARALLEL` ya da backend'de daha uzun zaman aşımı kullanılabilir. |
| **Test seti küçük.** | 6 soru (servisin kendi setinde 21) genel doğruluk için yeterli değil. | Jüri için daha geniş bir set ve backend Mock modu ile karşılaştırma tablosu hazırlanacak. |
| **`/mentor/chat` sözleşmede yok.** | Servis tarafı hazır (taslak), ama backend ve frontend henüz bağlı değil. | Halil'in onayı bekleniyor (`/api/mentor/chat`). |

## Testi tekrarlamak için

Üç terminal gerekiyor, ayrıntılar [`docs/ai-integration-test.md`](../../docs/ai-integration-test.md) belgesinde:

```bash
# 1) yapay zeka servisi
cd ai && source .venv/Scripts/activate && uvicorn app.main:app --port 8000
# 2) backend
cd backend && dotnet run --project src/EsitEgitim.Api --launch-profile http
# 3) duman testi (dakikada en fazla 1 kez)
powershell -ExecutionPolicy Bypass -File backend/tools/ai-smoke.ps1
```

Servisin kendi testleri (backend gerekmez): `cd ai && python -m tests.test_search && python -m tests.test_analyze && python -m tests.test_rank && python -m tests.test_mentor`

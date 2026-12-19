# Yapay Zeka Entegrasyon Testi (Ollama olan bilgisayarda)

Bu belge, backend'i gerçek yapay zeka servisiyle (Ollama + qwen3:8b + bge-m3) birlikte denemek içindir. Backend tarafı taklit bir servisle test edildi; eksik olan, **gerçek modellerle** uçtan uca denemedir. Sohbet geçmişine gerek yok: her şey burada.

> **Yapay zeka asistanı kullanıyorsanız:** Önce kökteki `AGENTS.md`'yi, sonra bu belgeyi okutun. Testte bir sorun çıkarsa `backend/` klasöründe değişiklik yapmayın; çıktıyı Halil'e (backend) iletin.

## Backend'in yapay zekadan beklediği

- Backend her soruda iki çağrı yapar: `POST /analyze` (konu + zorluk), sonra `POST /rank` (eğitmen sıralaması). Sözleşme: [`ai-contract.md`](ai-contract.md).
- Adres `http://127.0.0.1:8000/`, zaman aşımı **8 sn** (`backend/src/EsitEgitim.Api/appsettings.json` → `Ai`).
- Servis kapalıysa, hata verirse veya 8 sn'de yanıt vermezse backend kendi basit analizine düşer ve konsola şu uyarıyı yazar:
  `Yapay zeka /analyze çağrısı başarısız (...); yedek analiz kullanılıyor.`
  **Test sırasında bu uyarı hiç görünmemeli.**
- `/rank` isteğinde her adayın `bio` alanı da gelir (boş olabilir).

## Gerekenler

| | |
|---|---|
| Ollama + modeller | `ollama pull qwen3:8b` ve `ollama pull bge-m3` |
| Python 3.11+ | yapay zeka servisi için (`ai/README.md`) |
| .NET 9 SDK | `dotnet --version` → 9.0.x |
| SQL Server LocalDB | Visual Studio ile gelir; `sqllocaldb info` çalışıyorsa var |

## Adımlar

**1. Son hali alın** (depo kökünde):
```powershell
git pull
```

**2. Yapay zeka servisini başlatın** (ayrı bir terminal, `ai/README.md`'deki kurulum bir kez yapılmış olmalı):
```powershell
cd ai
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --port 8000
```
Konsolda `Hazır: 74 konu ...` yazana kadar bekleyin (modeller belleğe yüklenir).

**3. Backend'i başlatın** (ayrı bir terminal):
```powershell
cd backend
dotnet tool restore
dotnet run --project src/EsitEgitim.Api --launch-profile http
```
İlk açılışta veritabanını kendisi oluşturur ve demo hesapları yükler. `Now listening on: http://localhost:5031` görünce hazırdır. (Visual Studio ile açıp F5 de olur.)

**4. Duman testini çalıştırın** (üçüncü terminal, depo kökünde):
```powershell
powershell -ExecutionPolicy Bypass -File backend\tools\ai-smoke.ps1
```
Betik demo hesaplarla 6 soru gönderir (ortaokul matematik, lise matematik ve fizik). Her soru için önce yapay zeka servisine doğrudan sorar, sonra aynı soruyu backend üzerinden öğrenci olarak gönderir, ardından soruyu iptal eder. Bir dakikada en fazla bir kez çalıştırın (öğrenci başına dakikada 3 soru sınırı var).

## Sonucu okuma

Örnek çıktı:
```
Ogrenci Beklenen   YapayZeka Backend   Konu        Zorluk Guven Kaynak YzMs BackendMs BackendYzKullandi Dogru
elif    O7-MAT-03  O7-MAT-03 O7-MAT-03 Rasyonel... 2      0,86  llm    2400 2650      True              True
```

| Sütun | Anlamı | Beklenen |
|---|---|---|
| `BackendYzKullandi` | Backend'in bulduğu konu = servisin bulduğu konu | **Hepsi `True`** (değilse backend yedeğe düşmüştür → konsoldaki uyarıya bakın) |
| `Dogru` | Bulunan konu beklenen konu mu | Çoğunluk `True`; yanlışlar yapay zekanın kalite konusu |
| `Kaynak` | `llm` ya da `embedding` (LLM hata verdi, servis kendi yedeğine düştü) | `llm` |
| `YzMs` | Servisin tek başına cevap süresi | 8000'in epey altında (README'ye göre 2–4 sn) |
| `BackendMs` | Öğrencinin soru gönderme süresi (analyze + rank) | `YzMs`'ten biraz fazla |
| `Durum` (tabloda yoksa önemsiz) | Soru bir eğitmene düştü mü | `Offered` |

Ayrıca **backend konsolunda** `warn:` ile başlayan satır var mı bakın.

## Sorun giderme

| Belirti | Neden / çözüm |
|---|---|
| `BackendYzKullandi` = `False`, konsolda "yedek analiz kullanılıyor ... timed out" | Servis 8 sn'yi aşıyor. Önce servisi ısıtın (bir kez `/analyze` çağırın) ve tekrar deneyin. Hâlâ yavaşsa geçici olarak süreyi artırın: backend'i başlatmadan önce `$env:Ai__TimeoutSeconds = "15"` |
| Konsolda "yedek analiz ... Connection refused" | Servis 8000'de çalışmıyor ya da başka adreste. `http://127.0.0.1:8000/health` tarayıcıda açılıyor mu? |
| "yedek ... 422" | İstek gövdesi servisin şemasına uymuyor: çıktıyı Halil'e iletin |
| Backend açılışında LocalDB hatası | `sqllocaldb start MSSQLLocalDB` deneyin; Visual Studio kuruluysa LocalDB de vardır |
| `429` | Dakikalık sınır: 1 dk bekleyip tekrar çalıştırın |

## Alternatif: servis sizde, backend Halil'de

Backend'i kurmak istemezseniz yapay zeka servisini ağa açın: `uvicorn app.main:app --host 0.0.0.0 --port 8000` (Windows güvenlik duvarında 8000'e izin verin). Halil kendi backend'ini `$env:Ai__BaseUrl = "http://<sizin-IP>:8000/"` ile başlatır. Aynı ağda olmanız gerekir; demo için yerel kurulum daha güvenilirdir.

## Sonucu iletme

Betik çıktısını (tablo + son iki satır) ve backend konsolundaki `warn:` satırlarını Halil'e gönderin.

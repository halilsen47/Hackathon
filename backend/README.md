# EsitEgitim Backend (ASP.NET Core 9 + SQL Server)

> .NET 9 hedeflenir (Visual Studio 2022 17.12+ ile açılır). `global.json` SDK 9.0.3xx kullanımını sabitler; makinede .NET 9 SDK kurulu olmalı.

## Çalıştırma

```powershell
cd backend
dotnet tool restore
dotnet run --project src/EsitEgitim.Api --launch-profile http
```

- Swagger: http://localhost:5031/swagger
- Sağlık kontrolü: http://localhost:5031/health
- Uygulama açılışta veritabanını (LocalDB `EsitEgitimDb`) otomatik migrate eder; rolleri, müfredatı ve demo verisini yükler.

Yeni migration:

```powershell
dotnet ef migrations add <Ad> -p src/EsitEgitim.Infrastructure -s src/EsitEgitim.Api -o Persistence/Migrations
```

## Katmanlar

| Proje | İçerik |
|---|---|
| `EsitEgitim.Core` | Domain entity'leri, enum'lar, roller (iş kuralları buraya eklenecek) |
| `EsitEgitim.Infrastructure` | EF Core `AppDbContext`, entity konfigürasyonları, migration'lar, seed |
| `EsitEgitim.Api` | Controller'lar, JWT, CORS, Swagger, (ileride) SignalR hub'ları |

## Ortak sözleşmeler

- `shared/curriculum.json`: MEB konu listesi. Backend ve yapay zeka servisi aynı dosyayı kullanır; **`code` alanı ortak anahtardır**, mevcut kodları değiştirmeyin.
- JSON'da enum'lar metin olarak gider (`"Ortaokul"`, `"Available"` ...).

## Demo hesaplar (yalnızca Development)

Şifreler `src/EsitEgitim.Api/appsettings.Development.json` içindeki `Seed` bölümündedir.

| E-posta | Rol | Not |
|---|---|---|
| admin@demo.local | Admin | |
| ayse.gonullu@demo.local | Volunteer | Onaylı, müsait – Ortaokul/Lise Matematik |
| mehmet.gonullu@demo.local | Volunteer | Onaylı, müsait – Lise Fizik, Ortaokul Fen |
| zeynep.mentor@demo.local | Volunteer | Onaylı, çevrimdışı – Bilgisayar Müh. mentorluğu |
| can.bekleyen@demo.local | Volunteer | **Onay bekliyor** (admin onay ekranı için) |
| elif.ogrenci@demo.local | Student | 7. sınıf, **altyazı ihtiyacı var** |
| emre.ogrenci@demo.local | Student | 12. sınıf, bölüm kararsızı |
| bagisci@demo.local | Donor | |

## Mevcut endpoint'ler

- `GET /api/curriculum?level=&grade=&subject=`
- `GET /api/curriculum/subjects?level=`

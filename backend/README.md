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

## Endpoint'ler

Swagger'da **Authorize** butonuna giriş cevabındaki `accessToken` değerini yapıştırın.

| Metot | Yol | Yetki | Açıklama |
|---|---|---|---|
| POST | `/api/auth/register/student` | herkes | Öğrenci kaydı, token döner |
| POST | `/api/auth/register/volunteer` | herkes | Gönüllü kaydı → `Pending` (admin onayı gerekir) |
| POST | `/api/auth/register/donor` | herkes | Bağışçı kaydı |
| POST | `/api/auth/login` | herkes | Giriş, token döner |
| GET | `/api/auth/me` | giriş yapmış | Kullanıcı + gönüllü onay durumu |
| GET/PUT | `/api/students/me` | Student | Öğrenci profili |
| GET/PUT | `/api/volunteers/me` | Volunteer | Gönüllü profili, yetkinlik ve müsaitlik |
| GET | `/api/volunteers?level=&subject=&mentorshipField=&onlyAvailable=` | giriş yapmış | Onaylı gönüllü arama |
| GET | `/api/volunteers/{id}` | giriş yapmış | Gönüllünün herkese açık profili |
| GET | `/api/admin/volunteers?status=Pending` | Admin | Onay bekleyen başvurular |
| GET | `/api/admin/volunteers/{id}` | Admin | Başvuru detayı |
| POST | `/api/admin/volunteers/{id}/approve` \| `reject` \| `suspend` | Admin | Karar (isteğe bağlı gövde: `{ "note": "..." }`) |
| GET | `/api/curriculum?level=&grade=&subject=` | herkes | Müfredat konuları |
| GET | `/api/curriculum/subjects?level=` | herkes | Ders adları |

### Kurallar
- Hatalar ProblemDetails biçiminde döner; doğrulama hatalarında `errors` alanı alan bazlı mesaj içerir.
- Gönüllü kaydında en az bir yetkinlik ve bir müsaitlik dilimi zorunlu. Ders adı müfredatta o kademede bulunmalı; saatler `"HH:mm"`, aynı gün içinde çakışamaz.
- Öğrenci sınıfı kademeyle uyumlu olmalı (İlkokul 1-4, Ortaokul 5-8, Lise 9-12).
- Onay akışı: `Pending → Approved | Rejected`, `Approved → Suspended`, `Rejected | Suspended → Approved`. Askıya alınan gönüllü `Offline` olur ve aramalardan düşer.
- Güvenlik: auth uçlarında IP başına dakikada 10 istek (429); 5 hatalı şifrede hesap 5 dk kilitlenir (423).
- `ApprovedVolunteer` yetki politikası (`[Authorize(Policy = Policies.ApprovedVolunteer)]`) yalnızca onaylı gönüllüleri geçirir ve durumu her istekte veritabanından okur; kuyruk/çağrı uçları bunu kullanacak.

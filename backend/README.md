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
| burak.mentor@demo.local | Volunteer | Onaylı, müsait – Tıp mentorluğu, Lise Biyoloji |
| selin.gonullu@demo.local | Volunteer | Onaylı, müsait – İlkokul Matematik/Türkçe, Ortaokul Türkçe |
| can.bekleyen@demo.local | Volunteer | **Onay bekliyor** (admin onay ekranı için) |
| elif.ogrenci@demo.local | Student | 7. sınıf, Van, **altyazı ihtiyacı var** |
| emre.ogrenci@demo.local | Student | 12. sınıf, Şanlıurfa, bölüm kararsızı |
| mert.ogrenci@demo.local | Student | 4. sınıf, Hakkari |
| bagisci@demo.local | Donor | |

Demo etkinliği (yalnızca yoksa eklenir): geçmiş oturumlar ve puanlar (Ayşe ★4.67, Mehmet ★4.5), önümüzdeki 3 güne açık dersler (yaklaşan ders kalmadıysa her açılışta yeniden), 4 ihtiyaç ilanı + 1 taahhüt, Emre → Zeynep bekleyen mentorluk isteği. Temiz demo için veritabanını silip yeniden başlatın: `dotnet ef database drop` (ya da SSMS/`sqlcmd` ile `EsitEgitimDb`'yi silin).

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
| PUT | `/api/volunteers/me/presence` | Onaylı gönüllü | `{ "presence": "Available" \| "Offline" }` |
| GET | `/api/volunteers/me/offer` | Onaylı gönüllü | Yanıt bekleyen çağrı (yoksa 204) |
| POST | `/api/questions` | Student | Soru gönder → analiz → eğitmene çağrı (`{ "text": "...", "subject": "Fizik" }`; `subject` isteğe bağlı ders ipucu: konu bulunamazsa ya da çelişirse eşleştirme bu derse göre) |
| GET | `/api/questions/current` | Student | Açık soru (yoksa 204) |
| GET | `/api/questions/{id}` | sahibi / eğitmen / Admin | Soru durumu |
| POST | `/api/questions/{id}/cancel` | Student | Oturum başlamadan iptal |
| POST | `/api/questions/{id}/complete` | öğrenci veya eğitmen | Oturumu bitir; eğitmen tekrar müsait |
| POST | `/api/offers/{id}/accept` \| `reject` | Onaylı gönüllü | Çağrıyı kabul (oturum açılır) / reddet (sıradakine geçer) |
| GET | `/api/lessons?level=&subject=&topicCode=&onlyAvailable=` | giriş yapmış | Yaklaşan/canlı açık dersler |
| GET | `/api/lessons/mine` | Student / Volunteer | Kayıtlı olduğum / açtığım dersler |
| GET | `/api/lessons/{id}` | giriş yapmış | Ders detayı |
| POST | `/api/lessons` | Onaylı gönüllü | Açık ders oluştur (konu yetkinliği, en fazla 5 yaklaşan ders) |
| POST / DELETE | `/api/lessons/{id}/enroll` | Student | Derse kayıt / kaydı sil |
| POST | `/api/lessons/{id}/start` \| `complete` \| `cancel` | Dersin eğitmeni | Başlat (15 dk önceden) / bitir / iptal |
| POST | `/api/sessions/{id}/ratings` | oturumun tarafları | Puan (1-5) + yorum, 7 gün içinde bir kez |
| GET | `/api/ratings/pending` | giriş yapmış | Puanlanmayı bekleyen oturumlar |
| GET | `/api/sessions/active` | giriş yapmış | Kullanıcının canlı oturumu (yoksa 204) |
| POST | `/api/mentor/chat` | Student | Yapay zeka kariyer mentorluğu sohbeti (geçmişi frontend gönderir) |
| POST | `/api/questions/photo` | Student | Fotoğraflı soru (multipart `image` + isteğe bağlı `text`, `subject`); metin kısaysa konu için fotoğraf yapay zekaya okutulur |
| GET | `/api/questions/{id}/image` | sahibi / çağrı alan eğitmen / Admin | Soru fotoğrafı |
| POST | `/api/solver/photo` | Student | Fotoğrafı çekilen soruyu yapay zeka ile çözme (multipart `image` JPEG/PNG/WEBP ≤ 5 MB, isteğe bağlı `note` ≤ 2000; fotoğraf saklanmaz) |
| POST | `/api/solver/text` | Student | Yazılı soruyu (ya da okunan metnin düzeltilmiş halini) çözme |
| GET | `/api/volunteers/{id}/ratings` | giriş yapmış | Gönüllünün aldığı yorumlar |
| POST | `/api/private-requests` | Student | Gönüllüden birebir ders / mentorluk randevusu isteği (tarih-saat önerisiyle) |
| GET | `/api/private-requests/mine?active=` | Student, Volunteer | Gönderilen / alınan istekler ve randevular |
| GET | `/api/private-requests/{id}` | iki taraf | İstek + pazarlık geçmişi |
| POST | `/api/private-requests/{id}/accept` \| `counter` | sırası gelen taraf | Son öneriyi kabul (randevu oluşur) / karşı teklif |
| POST | `/api/private-requests/{id}/reject` | Volunteer | Bekleyen isteği reddet |
| POST | `/api/private-requests/{id}/cancel` | Student (bekleyen), iki taraf (başlamamış randevu) | Geri çek / iptal |
| POST | `/api/private-requests/{id}/start` \| `complete` | randevunun gönüllüsü | Randevuyu başlat (15 dk önceden) / bitir |
| GET | `/api/complaints/reasons` | herkes | Şikâyet nedenleri |
| POST | `/api/complaints` | Student, Volunteer, Donor | Şikâyet (karşılaşılmış kullanıcı için; günde 5) |
| GET | `/api/complaints/mine` | Student, Volunteer, Donor | Şikâyetlerim |
| GET | `/api/admin/complaints?status=` | Admin | Şikâyet listesi |
| GET | `/api/admin/complaints/{id}` | Admin | Şikâyet ayrıntısı |
| POST | `/api/admin/complaints/{id}/review` \| `resolve` \| `dismiss` | Admin | İncelemeye al / sonuçlandır (`None` \| `SuspendVolunteer` \| `BanUser`) / yersiz bul |
| POST | `/api/admin/users/{id}/unban` | Admin | Yasağı kaldır |
| GET | `/api/donations/needs?category=&level=&city=` | Donor, Admin | Açık ihtiyaç ilanları (öğrencinin yalnızca adı, sınıfı, şehri) |
| POST | `/api/donations/needs` | Student | İhtiyaç ilanı (en fazla 3 açık) |
| GET | `/api/donations/needs/mine` | Student | İlanlarım + taahhütler |
| GET | `/api/donations/needs/{id}` | Donor, Admin, sahibi | İlan ayrıntısı |
| POST | `/api/donations/needs/{id}/close` | sahibi, Admin | İlanı kapat |
| POST | `/api/donations/needs/{id}/pledges` | Donor | Taahhüt (kalan adet kadar) |
| GET | `/api/donations/pledges/mine` | Donor | Taahhütlerim |
| POST | `/api/donations/pledges/{id}/cancel` | Donor | Teslim edilmemiş taahhüdü iptal |
| POST | `/api/donations/pledges/{id}/delivered` | Student | Teslim aldım |
| GET | `/api/curriculum?level=&grade=&subject=` | herkes | Müfredat konuları |
| GET | `/api/curriculum/subjects?level=` | herkes | Ders adları |

### Kurallar
- Yasaklanan kullanıcının (`IsBanned`) token'ı her istekte kontrol edilir: yasak anında 401, girişte 403.
- Özel ders isteği: öğrenci başına en fazla 3 bekleyen, aynı gönüllüyle tek açık istek/randevu, istek başına en fazla 6 öneri; kabulde saat çakışması kontrol edilir; son önerinin saati geçen bekleyen istek `Expired` olur. Randevu bir `Private` oturumdur; oda, altyazı, puanlama diğer oturumlarla aynıdır.
- Hatalar ProblemDetails biçiminde döner; doğrulama hatalarında `errors` alanı alan bazlı mesaj içerir.
- Gönüllü kaydında en az bir yetkinlik ve bir müsaitlik dilimi zorunlu. Ders adı müfredatta o kademede bulunmalı; saatler `"HH:mm"`, aynı gün içinde çakışamaz.
- Öğrenci sınıfı kademeyle uyumlu olmalı (İlkokul 1-4, Ortaokul 5-8, Lise 9-12).
- Onay akışı: `Pending → Approved | Rejected`, `Approved → Suspended`, `Rejected | Suspended → Approved`. Askıya alınan gönüllü `Offline` olur ve aramalardan düşer.
- Hız sınırları (`appsettings.json` → `RateLimits`, dakika başına, aşılınca 429 + `Retry-After`): tüm API kullanıcı (yoksa IP) başına 120; auth uçları IP başına 10; soru gönderme 3; yazma işlemleri (ders açma, derse kayıt/çıkış, puanlama, profil ve durum güncelleme, özel ders isteği işlemleri, şikâyet, ihtiyaç ilanı, taahhüt) 20; mentorluk sohbeti 10; soru çözümü (fotoğraf + yazılı ortak) 5. SignalR, `/health` ve Swagger genel sınırın dışında; oda metotlarının kendi saniyelik sınırları var.
- 5 hatalı şifrede hesap 5 dk kilitlenir (423).
- `ApprovedVolunteer` yetki politikası (`[Authorize(Policy = Policies.ApprovedVolunteer)]`) yalnızca onaylı gönüllüleri geçirir ve durumu her istekte veritabanından okur; kuyruk/çağrı uçları bunu kullanacak.

## Anlık soru akışı

```
POST /api/questions → Analyzing → (yapay zeka: konu+zorluk) → Matching
  → aday eğitmenler: onaylı + Available + kademe/ders uyumlu → yapay zeka sıralaması
  → 1. eğitmene çağrı (eğitmen Busy, 30 sn süre) → Offered
       ├─ accept  → InSession (Jitsi odası, altyazı bayrağı) → complete → Completed (eğitmen Available)
       ├─ reject  → eğitmen Available, sıradaki eğitmene çağrı
       └─ 30 sn yanıt yok → eğitmen Offline, sıradaki eğitmene çağrı
  → aday kalmadı → NoVolunteer
```

- Öğrencinin aynı anda tek açık sorusu olabilir (409); soru gönderme kullanıcı başına dakikada 3 (429).
- Bir eğitmene aynı anda tek çağrı düşer (Busy rezervasyonu, `RowVersion` ile yarışa karşı korumalı).
- Ayarlar: `appsettings.json` → `Queue` (çağrı süresi, tur başına aday) ve `Ai` (`Mode: Http` varsayılan; servis kapalıysa, hata verirse veya 8 sn'de cevap vermezse otomatik olarak yerleşik basit analize düşer, logda uyarı görünür; `Mock` yapılırsa servis hiç çağrılmaz). Yapay zeka servisi `ai/` klasöründe, çalıştırma: `ai/README.md`. Sözleşme: [`docs/ai-contract.md`](../docs/ai-contract.md).
- Tek sunucu varsayımı: soru kilitleri bellekte tutulur.

## SignalR (anlık bildirim)

Bağlantı: `/hubs/notifications?access_token=<JWT>` (`@microsoft/signalr` istemcisi `accessTokenFactory` ile bunu otomatik yapar).

| Olay | Kime | İçerik |
|---|---|---|
| `questionOffered` | eğitmen | `IncomingOfferDto` (offerId, soru metni, konu, sınıf, altyazı ihtiyacı, `expiresAt`) |
| `offerWithdrawn` | eğitmen | `{ offerId, reason: "timeout" \| "cancelled" }` |
| `questionUpdated` | öğrenci (ve bitişte eğitmen) | `QuestionDto` (durum, deneme sayısı, oturum/video linki) |
| `presenceChanged` | eğitmen | `{ presence }` (sistem Busy/Available/Offline yaptığında) |

| `lessonStarted` / `lessonCancelled` | açık dersin kayıtlı öğrencileri | `{ lessonId, title, startsAt, meetingUrl }` |
| `privateRequestUpdated` | özel ders isteğinin karşı tarafı | `PrivateRequestDto` (alıcının gözünden; `isMyTurn`, randevu başladıysa `session.meetingUrl`) |
| `donationUpdated` | ilan sahibi öğrenci | `NeedDto` (taahhüt geldi / iptal edildi) |

### Canlı oturum odası

Aynı bağlantı üzerinden; oturum **Live** iken yalnızca eğitmen ve katılımcılar girebilir. Durum bellekte tutulur (tek sunucu) ve oturum bitince silinir.

| İstemci → sunucu | Açıklama |
|---|---|
| `JoinSession(sessionId)` → `RoomSnapshot` | Üyeler, tahtanın hali, son 50 altyazı |
| `SendCaption(sessionId, text, isFinal, latencyMs)` | Tarayıcıdaki konuşma tanımanın çıktısı; saniyede 5 |
| `DrawWhiteboard(sessionId, op)` | `type`: stroke / shape / text / formula (`id` ile ekle-güncelle), erase (`targetId`), clear; saniyede 30, en fazla 16 KB |
| `SetDrawPermission(sessionId, studentId, canDraw)` | Eğitmen öğrenciye kalem verir |
| `LeaveSession(sessionId)` | |

| Sunucu → oda | |
|---|---|
| `roomMembers`, `captionReceived`, `whiteboardOp`, `drawPermissionChanged`, `sessionEnded` | Odadakilere (gönderen hariç) |
| `paceWarning` | Yalnızca eğitmene: son 20 sn'de >150 kelime/dk (`tooFast`) veya `latencyMs` > 3000 (`captionLag`); 15 sn'de en fazla bir |

Eşikler: `appsettings.json` → `Live`.

```js
const conn = new signalR.HubConnectionBuilder()
  .withUrl("http://localhost:5031/hubs/notifications", { accessTokenFactory: () => token })
  .withAutomaticReconnect().build();
conn.on("questionOffered", offer => showIncomingCall(offer));
await conn.start();
```

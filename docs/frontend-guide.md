# Frontend Rehberi (Backend API ile çalışma)

Bu belge frontend geliştiricisi ve onun kullandığı yapay zeka asistanı içindir. Backend'de **gerçekten var olan** her şeyi anlatır.

> **Yapay zeka asistanı için kurallar**
> 1. Burada ya da Swagger'da olmayan bir endpoint, alan veya olay **uydurma**. Gerekiyorsa ekranı sahte (mock) veriyle tasarla, kodda `// TODO(backend): ...` ile işaretle ve backend sorumlusuna sor.
> 2. Alan adları, enum değerleri ve durum geçişleri buradaki tiplerle birebir aynı olmalı.
> 3. Bu belge ile Swagger çelişirse **Swagger doğrudur** (`http://localhost:5031/swagger/v1/swagger.json`).
> 4. "Henüz yok" bölümündeki özellikleri backend hazır olmadan gerçek API'ye bağlama.

Son güncelleme: backend 3. adım (kayıt/giriş, profiller, admin onayı, anlık soru kuyruğu, SignalR).

---

## 1. Ürün özeti

Okula erişimde zorlanan ilkokul, ortaokul ve lise öğrencilerini gönüllü eğitmenler, mentorlar ve bağışçılarla buluşturan bir platform.

| Rol | Ne yapar |
|---|---|
| **Student** (öğrenci) | Soru sorar, eğitmene bağlanır, gönüllüleri arar. Duyma engelli öğrenciler için `needsCaptions` alanı var. |
| **Volunteer** (gönüllü eğitmen/mentor) | Kayıt olur, **admin onayından sonra** müsait olup anlık soru çağrısı alır. |
| **Donor** (bağışçı) | Şimdilik sadece kayıt/giriş (bağış ekranları sonra). |
| **Admin** | Gönüllü başvurularını onaylar, reddeder, askıya alır. |

Oturumlar **görüntülü görüşme + dijital tahta** (hoca formül yazıp anlatabilir) olarak planlanıyor. Şu an backend yalnızca Jitsi görüntülü görüşme linki üretiyor; tahta ve canlı altyazı sonraki adımda gelecek.

---

## 2. Bağlantı

| | |
|---|---|
| API adresi | `http://localhost:5031` |
| Swagger | `http://localhost:5031/swagger` |
| SignalR | `http://localhost:5031/hubs/notifications` |
| CORS'ta izinli | `http://localhost:5173` (Vite), `http://localhost:3000` |

Backend'i çalıştırma: `backend/README.md`. Tipleri otomatik üretmek isterseniz:
```bash
npx openapi-typescript http://localhost:5031/swagger/v1/swagger.json -o src/api/schema.d.ts
```

### Kimlik doğrulama
- Giriş ve kayıt uçları `AuthResponse` döner. `accessToken` (JWT) her istekte `Authorization: Bearer <token>` başlığıyla gönderilir.
- Token 4 saat geçerli, yenileme (refresh) yok. Süresi dolunca 401 gelir → giriş ekranına yönlendirin.
- Kullanıcının rolü `user.roles` dizisindedir (`"Student" | "Volunteer" | "Donor" | "Admin"`). Girişten sonra role göre yönlendirin.
- Gönüllünün onay durumu `user.volunteerStatus`'tadır. Güncel durum için `GET /api/auth/me`.

### Zaman ve enum biçimi
- Tüm zamanlar **UTC**. Sonunda `Z` olmayan değerleri de UTC kabul edin (`new Date(value.endsWith("Z") ? value : value + "Z")`), ekranda yerel saate çevirin.
- Enum'lar JSON'da **metin** olarak gelir ve gider (`"Ortaokul"`, `"Available"`), sayı değil.
- Müsaitlik saatleri `"HH:mm"` biçiminde metindir (`"19:00"`).

### Hata biçimi
Hatalar ProblemDetails biçiminde döner:
```json
{
  "status": 400,
  "title": "Doğrulama hatası",
  "detail": "Gönderilen bilgilerde hatalar var.",
  "errors": { "Grade": ["Lise için sınıf 9-12 arasında olmalı."], "Expertises[0]": ["..."] }
}
```
- `title` kullanıcıya gösterilebilecek Türkçe mesajdır.
- `errors` yalnızca doğrulama hatalarında gelir. Anahtarlar PascalCase olabilir (`"Grade"`, `"Availability[1]"`): form alanlarıyla **büyük/küçük harf duyarsız** eşleştirin.

| Kod | Anlamı | Önerilen davranış |
|---|---|---|
| 400 | Doğrulama hatası | Alan altına `errors` mesajlarını yaz |
| 401 | Giriş yok / token süresi doldu / hatalı şifre | Girişe yönlendir (girişte: "E-posta veya şifre hatalı") |
| 403 | Yetki yok (rol uymuyor, gönüllü onaylı değil, hesap kapatılmış) | `title`'ı göster |
| 404 | Bulunamadı | |
| 409 | Durum çakışması (ör. zaten açık soru var, çağrı artık geçerli değil) | `title`'ı göster, ekranı yenile |
| 423 | 5 hatalı şifre → hesap 5 dk kilitli | `title`'ı göster |
| 429 | Çok fazla istek (giriş/kayıt: IP başına dk'da 10; soru: kullanıcı başına dk'da 3) | "Biraz bekleyin" uyarısı; `Retry-After` başlığı saniye cinsinden |

---

## 3. Tipler (TypeScript)

```ts
// ---------- Enum'lar
type EducationLevel = "Ilkokul" | "Ortaokul" | "Lise";      // İlkokul 1-4, Ortaokul 5-8, Lise 9-12. sınıf
type Role = "Student" | "Volunteer" | "Donor" | "Admin";
type VolunteerApprovalStatus = "Pending" | "Approved" | "Rejected" | "Suspended";
type PresenceStatus = "Offline" | "Available" | "Busy";      // Busy'yi sistem verir, kullanıcı seçemez
type ExpertiseKind = "Curriculum" | "Mentorship";
type DayOfWeek = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
type QuestionStatus = "Created" | "Analyzing" | "Matching" | "Offered" | "InSession"
                    | "Completed" | "NoVolunteer" | "Cancelled";
type SessionStatus = "Scheduled" | "Live" | "Completed" | "Cancelled";

// ---------- Ortak
interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number; }

// ---------- Kimlik
interface CurrentUser {
  id: string; fullName: string; email: string; roles: Role[];
  volunteerStatus: VolunteerApprovalStatus | null;   // sadece gönüllülerde dolu
}
interface AuthResponse { accessToken: string; expiresAt: string; user: CurrentUser; }

interface LoginRequest { email: string; password: string; }
interface RegisterStudentRequest {
  fullName: string; email: string; password: string;   // şifre en az 8 karakter
  level: EducationLevel; grade: number;                // sınıf kademeyle uyumlu olmalı
  city?: string; interests?: string; needsCaptions: boolean;
}
interface RegisterDonorRequest { fullName: string; email: string; password: string; }
interface RegisterVolunteerRequest {
  fullName: string; email: string; password: string;
  university?: string; department: string; occupation?: string; bio?: string;
  expertises: ExpertiseInput[];      // en az 1
  availability: AvailabilityInput[]; // en az 1, aynı gün içinde çakışamaz
}
interface ExpertiseInput {
  kind: ExpertiseKind;
  level?: EducationLevel;      // Curriculum için zorunlu
  subject?: string;            // Curriculum için zorunlu; /api/curriculum/subjects?level=... listesinden
  topicCode?: string;          // isteğe bağlı belirli konu; /api/curriculum listesinden
  mentorshipField?: string;    // Mentorship için zorunlu, ör. "Bilgisayar Mühendisliği"
}
interface AvailabilityInput { dayOfWeek: DayOfWeek; startTime: string; endTime: string; } // "HH:mm"

// ---------- Müfredat
interface CurriculumTopic { code: string; level: EducationLevel; grade: number; subject: string; unit: string; topic: string; }

// ---------- Profiller
interface StudentProfile {
  userId: string; fullName: string; email: string;
  level: EducationLevel; grade: number; city: string | null; interests: string | null; needsCaptions: boolean;
}
interface UpdateStudentProfileRequest {
  level: EducationLevel; grade: number; city?: string; interests?: string; needsCaptions: boolean;
}
interface Expertise {
  id: string; kind: ExpertiseKind; level: EducationLevel | null; subject: string | null;
  topicCode: string | null; topicName: string | null; mentorshipField: string | null;
}
interface Availability { dayOfWeek: DayOfWeek; startTime: string; endTime: string; }
interface VolunteerProfile {          // gönüllünün kendisi ve admin görür
  userId: string; fullName: string; email: string; registeredAt: string;
  university: string | null; department: string; occupation: string | null; bio: string | null;
  approvalStatus: VolunteerApprovalStatus; reviewedAt: string | null; reviewNote: string | null;
  presence: PresenceStatus; ratingAverage: number; ratingCount: number;
  expertises: Expertise[]; availability: Availability[];
}
interface VolunteerPublic {           // öğrencilerin gördüğü (e-posta yok)
  userId: string; fullName: string; university: string | null; department: string;
  occupation: string | null; bio: string | null; presence: PresenceStatus;
  ratingAverage: number; ratingCount: number; expertises: Expertise[]; availability: Availability[];
}
type UpdateVolunteerProfileRequest = Omit<RegisterVolunteerRequest, "fullName" | "email" | "password">;

// ---------- Anlık soru
interface SessionInfo {
  id: string; title: string; meetingUrl: string | null;   // Jitsi görüntülü görüşme linki
  volunteerId: string; volunteerName: string; studentId: string; studentName: string;
  captionsEnabled: boolean; startsAt: string; status: SessionStatus;
}
interface Question {
  id: string; text: string; status: QuestionStatus;
  topicCode: string | null; topicName: string | null; subject: string | null;
  difficulty: number | null;           // 1-5
  analysisConfidence: number | null;   // 0-1
  attemptCount: number;                // kaç eğitmene teklif edildi
  createdAt: string; closedAt: string | null;
  session: SessionInfo | null;         // InSession/Completed iken dolu
}
interface IncomingOffer {              // eğitmenin ekranına düşen çağrı
  offerId: string; questionId: string; text: string;
  topicCode: string | null; topicName: string | null; subject: string | null;
  level: EducationLevel; grade: number; difficulty: number | null;
  studentFirstName: string; needsCaptions: boolean;
  expiresAt: string;                   // bu ana kadar yanıt verilmezse çağrı düşer (30 sn)
}
```

---

## 4. Endpoint'ler

| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| POST | `/api/auth/register/student` | herkes | `RegisterStudentRequest` → `AuthResponse` |
| POST | `/api/auth/register/volunteer` | herkes | `RegisterVolunteerRequest` → `AuthResponse` (durum `Pending`) |
| POST | `/api/auth/register/donor` | herkes | `RegisterDonorRequest` → `AuthResponse` |
| POST | `/api/auth/login` | herkes | `LoginRequest` → `AuthResponse` |
| GET | `/api/auth/me` | giriş yapmış | → `CurrentUser` |
| GET | `/api/curriculum?level=&grade=&subject=` | herkes | → `CurriculumTopic[]` |
| GET | `/api/curriculum/subjects?level=` | herkes | → `string[]` (ders adları) |
| GET / PUT | `/api/students/me` | Student | → `StudentProfile` / `UpdateStudentProfileRequest` → `StudentProfile` |
| GET / PUT | `/api/volunteers/me` | Volunteer (onaysız da) | → `VolunteerProfile` / `UpdateVolunteerProfileRequest` → `VolunteerProfile` |
| GET | `/api/volunteers?level=&subject=&mentorshipField=&onlyAvailable=&page=&pageSize=` | giriş yapmış | → `PagedResult<VolunteerPublic>` (yalnızca onaylılar; müsaitler önce) |
| GET | `/api/volunteers/{id}` | giriş yapmış | → `VolunteerPublic` |
| PUT | `/api/volunteers/me/presence` | **onaylı** Volunteer | `{ presence: "Available" \| "Offline" }` → aynısı |
| GET | `/api/volunteers/me/offer` | onaylı Volunteer | → `IncomingOffer` veya **204** (çağrı yok) |
| POST | `/api/questions` | Student | `{ text }` (10-2000 karakter) → `Question` |
| GET | `/api/questions/current` | Student | → `Question` veya **204** |
| GET | `/api/questions/{id}` | sahibi / çağrı alan eğitmen / Admin | → `Question` |
| POST | `/api/questions/{id}/cancel` | Student | → `Question` (oturum başlamadan) |
| POST | `/api/questions/{id}/complete` | öğrenci veya eğitmen | → `Question` |
| POST | `/api/offers/{offerId}/accept` | onaylı Volunteer | → `Question` (oturum dolu) |
| POST | `/api/offers/{offerId}/reject` | onaylı Volunteer | → **204** |
| GET | `/api/admin/volunteers?status=Pending&page=&pageSize=` | Admin | → `PagedResult<VolunteerProfile>` |
| GET | `/api/admin/volunteers/{id}` | Admin | → `VolunteerProfile` |
| POST | `/api/admin/volunteers/{id}/approve` \| `reject` \| `suspend` | Admin | `{ note?: string }` (gövde isteğe bağlı) → `VolunteerProfile` |

---

## 5. Anlık bildirimler (SignalR)

```bash
npm i @microsoft/signalr
```
```ts
import * as signalR from "@microsoft/signalr";

const conn = new signalR.HubConnectionBuilder()
  .withUrl("http://localhost:5031/hubs/notifications", { accessTokenFactory: () => token })
  .withAutomaticReconnect()
  .build();

conn.on("questionOffered", (offer: IncomingOffer) => { /* eğitmen: gelen çağrı penceresi */ });
conn.on("offerWithdrawn", (e: { offerId: string; reason: "timeout" | "cancelled" }) => { /* pencereyi kapat */ });
conn.on("questionUpdated", (q: Question) => { /* öğrenci: durum ekranını güncelle */ });
conn.on("presenceChanged", (e: { presence: PresenceStatus }) => { /* eğitmen: durum göstergesi */ });

await conn.start();   // girişten hemen sonra başlatın, çıkışta conn.stop()
```

| Olay | Kime | Ne zaman |
|---|---|---|
| `questionOffered` | eğitmen | Soru bu eğitmene düştü |
| `offerWithdrawn` | eğitmen | Çağrı süresi doldu (`timeout`) veya öğrenci iptal etti (`cancelled`) |
| `questionUpdated` | öğrenci (bitişte eğitmen de) | Sorunun durumu değişti |
| `presenceChanged` | eğitmen | Sistem eğitmeni Busy / Available / Offline yaptı |

Bağlantı koparsa veya sayfa yenilenirse durumu REST ile toparlayın: öğrenci `GET /api/questions/current`, eğitmen `GET /api/volunteers/me/offer` ve `GET /api/volunteers/me`.

---

## 6. Akışlar ve ekranlar

### 6.1 Giriş ve kayıt
- Tek giriş ekranı; kayıt için üç sekme veya seçim: Öğrenci / Gönüllü / Bağışçı.
- **Öğrenci kaydı:** kademe seçilince sınıf seçenekleri daralsın (İlkokul 1-4, Ortaokul 5-8, Lise 9-12). "Duyma engelim var, altyazı istiyorum" onay kutusu = `needsCaptions`.
- **Gönüllü kaydı:** çok satırlı iki bölüm:
  - Yetkinlikler: her satırda tür seçimi. "Ders" ise kademe + ders (`/api/curriculum/subjects?level=`) + isteğe bağlı konu (`/api/curriculum?level=&subject=`). "Mentorluk" ise serbest metin alan.
  - Müsaitlik: gün + başlangıç + bitiş saati.
- Kayıttan sonra token gelir; gönüllü doğrudan "Onay bekleniyor" ekranına gider.

### 6.2 Gönüllü onay durumu
| `volunteerStatus` | Gösterilecek |
|---|---|
| `Pending` | "Başvurunuz inceleniyor." Profil düzenlenebilir, çağrı alınamaz. |
| `Approved` | Gönüllü paneli |
| `Rejected` | "Başvurunuz reddedildi" + `reviewNote` |
| `Suspended` | "Hesabınız askıya alındı" + `reviewNote` |

### 6.3 Öğrenci: soru sor
```
[Soru yaz] → POST /api/questions
  Analyzing/Matching  → "Sorun analiz ediliyor..." (kısa sürer)
  Offered             → "Eğitmen aranıyor... (attemptCount. eğitmen)"  — konu: topicName
  InSession           → "Eğitmen bağlandı: session.volunteerName" + [Görüşmeye katıl] (session.meetingUrl)
  NoVolunteer         → "Şu an uygun eğitmen yok." + [Tekrar dene] [Gönüllüleri incele]
  Completed           → teşekkür ekranı (puanlama sonraki adımda)
  Cancelled           → soru ekranına dön
```
- Aynı anda tek açık soru olabilir (409). Sayfa açılınca `GET /api/questions/current` ile açık soru varsa doğrudan durum ekranını göster.
- Oturum başlamadan [İptal] → `POST /api/questions/{id}/cancel`.
- Görüşmeden çıkarken [Bitir] → `POST /api/questions/{id}/complete`.

### 6.4 Gönüllü paneli
- Üstte **müsaitlik anahtarı**: Available ↔ Offline (`PUT /api/volunteers/me/presence`). `Busy` iken devre dışı (çağrıda veya oturumda).
- **Gelen çağrı penceresi** (`questionOffered`): soru metni, konu, sınıf, zorluk, öğrencinin adı, altyazı ihtiyacı rozeti, `expiresAt`'e göre **geri sayım**, [Kabul et] [Reddet].
  - Kabul → `POST /api/offers/{offerId}/accept` → oturum ekranı (`session.meetingUrl`).
  - Reddet → `POST /api/offers/{offerId}/reject` → eğitmen tekrar Available.
  - Süre dolarsa `offerWithdrawn(timeout)` gelir ve eğitmen **Offline** yapılır: "Çağrıyı kaçırdınız, tekrar müsait olmak için anahtarı açın" uyarısı.
  - 409 gelirse çağrı artık geçerli değildir (iptal/süre doldu): pencereyi kapat.
- **Oturum ekranı:** görüntülü görüşme + [Oturumu bitir] (`POST /api/questions/{id}/complete`). `captionsEnabled` true ise "Bu öğrenci altyazı kullanıyor, tane tane konuşun" bilgisi.

### 6.5 Oturum odası (görüntülü görüşme)
- `meetingUrl` bir Jitsi odasıdır. Sayfaya gömmek için Jitsi IFrame API (`https://meet.jit.si/external_api.js`) veya basitçe yeni sekmede açın.
- Planlanan yerleşim: solda/üstte görüntü, yanında **dijital tahta** (formül yazılabilir), altta **canlı altyazı** şeridi. Tahta ve altyazı backend'de henüz yok; yerleşimi şimdiden bu üç bölüme göre tasarlayabilirsiniz.

### 6.6 Öğrenci: gönüllüleri incele
- `GET /api/volunteers` ile filtreli liste (kademe, ders, mentorluk alanı, sadece müsaitler). Kartta ad, bölüm, üniversite, puan, yetkinlik etiketleri, müsaitlik saatleri.
- Profil sayfası: `GET /api/volunteers/{id}`. "Birebir ders iste" butonu tasarlanabilir ama **backend henüz yok** (bkz. 7).

### 6.7 Admin paneli
- Varsayılan sekme: bekleyen başvurular (`status=Pending`). Diğer sekmeler: Approved / Rejected / Suspended.
- Detayda bölüm, üniversite, yetkinlikler, müsaitlik; not alanı + [Onayla] [Reddet] (Pending için) / [Askıya al] (Approved için) / [Yeniden onayla] (Rejected/Suspended için).
- İzin verilmeyen geçişte 409 gelir; butonları duruma göre gösterin.

---

## 7. Henüz backend'de olmayanlar

Bu ekranları **mock veriyle** tasarlayabilirsiniz; gerçek API'ye bağlamayın, `TODO(backend)` ile işaretleyin.

| Özellik | Planlanan adım |
|---|---|
| Canlı altyazı + eğitmene "daha yavaş konuşun" uyarısı | 4 |
| Dijital tahta (formül yazma, oturumdakilere anlık yansıma) | 4 |
| Oturum sonu çift yönlü puanlama ve yorum | 4 |
| Toplu açık dersler (eğitmen ders açar, öğrenciler katılır) | 4 |
| Birebir ders talebi + karşı teklif ("19:00 olmaz, 21:00 olur") | 6 |
| Rezervasyon (müsaitlik saatlerinden) | 6 |
| Bağış / ihtiyaç listesi | 6 |
| Şikayet ve moderasyon ekranları | 6 |
| Yapay zeka kariyer mentorluğu sohbeti | yapay zeka servisi ile birlikte |

---

## 8. Demo hesaplar (yalnızca yerel geliştirme)

Şifreler `backend/src/EsitEgitim.Api/appsettings.Development.json` → `Seed` bölümünde.

| E-posta | Rol | Durum |
|---|---|---|
| admin@demo.local | Admin | |
| ayse.gonullu@demo.local | Volunteer | Onaylı, Ortaokul/Lise Matematik |
| mehmet.gonullu@demo.local | Volunteer | Onaylı, Lise Fizik, Ortaokul Fen |
| zeynep.mentor@demo.local | Volunteer | Onaylı, Bilgisayar Müh. mentorluğu |
| can.bekleyen@demo.local | Volunteer | Onay bekliyor |
| elif.ogrenci@demo.local | Student | 7. sınıf, altyazı istiyor |
| emre.ogrenci@demo.local | Student | 12. sınıf |
| bagisci@demo.local | Donor | |

Anlık soru akışını denemek için: bir tarayıcıda `ayse.gonullu` ile girip müsait olun, başka bir tarayıcıda (veya gizli pencerede) `elif.ogrenci` ile Matematik sorusu sorun.

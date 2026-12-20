# Frontend Rehberi: Uygulamayı Baştan Sona Kurmak

Bu belge frontend geliştiricisi ve onun kullandığı yapay zeka asistanı içindir. Uygulamanın tamamını anlatır: hangi sayfalar var, her sayfada ne gösterilir, hangi endpoint çağrılır, hangi SignalR olayı dinlenir. Ayrıca backend'de **olmayan** şeyleri açıkça listeler.

> **Yapay zeka asistanı için kurallar**
> 1. Burada veya Swagger'da olmayan endpoint, alan ya da olay **uydurma**. Gerekiyorsa ekranı sahte (mock) veriyle tasarla, kodda `// TODO(backend): ...` ile işaretle ve backend sorumlusuna (Halil) sor. Olmayanların listesi [§10](#10-backendde-olmayanlar)'da.
> 2. Alan adları, enum değerleri ve durum geçişleri buradaki tiplerle birebir aynı olmalı. JSON alanları **camelCase**, enum'lar **metin**.
> 3. Bu belge ile Swagger çelişirse **Swagger doğrudur**: `http://localhost:5031/swagger/v1/swagger.json`.
> 4. Yalnızca `frontend/` klasöründe değişiklik yap; `backend/`, `ai/`, `shared/` başka ekiplerin.
> 5. Bir iş kuralını (ör. "en fazla 3 bekleyen istek") frontend'de tekrar uygulamak zorunda değilsin: backend zaten kontrol eder ve Türkçe `title` ile 409/400 döner. Frontend butonları duruma göre gösterir/gizler, hatayı kullanıcıya gösterir.

Son güncelleme: backend 6. adım. Backend'in planlanan bütün modülleri hazır: kimlik, profiller, admin onayı, anlık soru kuyruğu (yapay zeka analizi + eşleştirme), canlı oturum odası (görüntü + dijital tahta + altyazı + konuşma hızı uyarısı), açık dersler, puanlama, yapay zeka kariyer mentoru, **birebir özel ders/mentorluk randevusu (karşı teklifli)**, **şikâyet ve moderasyon**, **bağış/ihtiyaç eşleştirme**.

---

## İçindekiler
1. [Ürün özeti](#1-ürün-özeti)
2. [Teknik temel](#2-teknik-temel)
3. [Tipler (TypeScript)](#3-tipler-typescript)
4. [Endpoint'ler](#4-endpointler)
5. [Anlık bildirimler ve oturum odası (SignalR)](#5-anlık-bildirimler-ve-oturum-odası-signalr)
6. [Sayfa haritası](#6-sayfa-haritası)
7. [Ekranlar ve akışlar](#7-ekranlar-ve-akışlar)
8. [Ortak bileşenler ve davranışlar](#8-ortak-bileşenler-ve-davranışlar)
9. [Mevcut frontend kodunda yapılacaklar](#9-mevcut-frontend-kodunda-yapılacaklar)
10. [Backend'de olmayanlar](#10-backendde-olmayanlar)
11. [Demo hesaplar ve demo senaryosu](#11-demo-hesaplar-ve-demo-senaryosu)

---

## 1. Ürün özeti

Okula erişimde zorlanan ilkokul, ortaokul ve lise öğrencilerini gönüllü eğitmenler, mentorlar ve bağışçılarla buluşturan bir platform. Tema: **eğitimde fırsat eşitliği için yapay zeka**.

| Rol | Ne yapar |
|---|---|
| **Student** (öğrenci) | Anlık soru sorar (yapay zeka konuyu bulur, uygun gönüllüye bağlar), açık derslere katılır, gönüllüden birebir ders/mentorluk randevusu ister, yapay zeka kariyer mentoruyla konuşur, eğitim ihtiyacını (kitap, tablet...) ilan eder, oturumları puanlar, şikâyet eder. Duyma engelli öğrenci için `needsCaptions`: oturumlarda canlı altyazı otomatik açılır. |
| **Volunteer** (gönüllü eğitmen/mentor) | Kayıt olur, **admin onayından sonra**: müsait olup anlık soru çağrısı alır, açık ders açar, birebir istekleri kabul eder veya karşı teklif verir, oturumda tahta kullanır, öğrenciyi puanlar. |
| **Donor** (bağışçı) | Öğrenci ihtiyaç ilanlarını görür, taahhüt verir ("2 adet gönderebilirim"), taahhüdünü iptal edebilir. Para platformdan geçmez. |
| **Admin** | Gönüllü başvurularını onaylar/reddeder/askıya alır, şikâyetleri inceler (işlem yok / askıya al / yasakla), yasak kaldırır, uygunsuz ihtiyaç ilanını kapatır. |

**Üç oturum türü** aynı oda ekranını kullanır (`SessionType`):

| Tür | Nasıl oluşur | Kim başlatır/bitirir |
|---|---|---|
| `Instant` (anlık soru) | Öğrenci soru sorar → gönüllü çağrıyı kabul eder → hemen başlar | Bitirme: öğrenci veya gönüllü (`/api/questions/{id}/complete`) |
| `Private` (birebir randevu) | Öğrenci istek gönderir → taraflar saat üzerinde anlaşır → randevu | Gönüllü başlatır/bitirir (`/api/private-requests/{id}/start`, `/complete`) |
| `OpenLesson` (açık ders) | Gönüllü ders açar → öğrenciler kayıt olur | Gönüllü başlatır/bitirir (`/api/lessons/{id}/start`, `/complete`) |

Oda: **görüntülü görüşme (Jitsi)** + **dijital tahta** (formül yazılabilir) + **canlı altyazı**. Görüntü/ses Jitsi'de, tahta ve altyazı bizim SignalR odamızdan akar.

---

## 2. Teknik temel

### 2.1 Bağlantı

| | |
|---|---|
| API | `http://localhost:5031` (frontend'de `VITE_API_URL` ile değiştirilebilir) |
| Swagger | `http://localhost:5031/swagger` |
| SignalR | `http://localhost:5031/hubs/notifications` |
| CORS'ta izinli | `http://localhost:5173` (Vite), `http://localhost:3000` |

Backend'i çalıştırma: `backend/README.md`. Tipleri otomatik üretmek isterseniz:
```bash
npx openapi-typescript http://localhost:5031/swagger/v1/swagger.json -o src/api/schema.d.ts
```

### 2.2 Kimlik doğrulama
- Giriş ve kayıt uçları `AuthResponse` döner. `accessToken` (JWT) her istekte `Authorization: Bearer <token>` başlığıyla gönderilir.
- Token 4 saat geçerli, yenileme (refresh) yok. Süresi dolunca 401 gelir → girişe yönlendirin.
- Rol `user.roles` dizisinde (`"Student" | "Volunteer" | "Donor" | "Admin"`). Girişten sonra role göre ana sayfaya yönlendirin ([§6](#6-sayfa-haritası)).
- Gönüllünün onay durumu `user.volunteerStatus`'ta; güncel hali için `GET /api/auth/me`.
- Admin bir kullanıcıyı **yasaklarsa**, o kullanıcının elindeki token da hemen geçersiz olur: sonraki istekte 401, girişte 403 "Bu hesap moderasyon kararıyla sistemden çıkarılmıştır."

### 2.3 Zaman ve enum biçimi
- Tüm zamanlar **UTC**. Gönderirken `new Date(...).toISOString()`. Gelen değerin sonunda `Z` yoksa da UTC kabul edin (`new Date(v.endsWith("Z") ? v : v + "Z")`), ekranda yerel saate çevirin (`toLocaleString("tr-TR")`).
- Gönüllü müsaitlik saatleri (`"19:00"`) **Türkiye saatidir**, UTC değil.
- Enum'lar JSON'da **metin** (`"Ortaokul"`, `"Available"`), sayı değil.

### 2.4 Hata biçimi
Hatalar ProblemDetails biçiminde döner:
```json
{
  "status": 400,
  "title": "Doğrulama hatası",
  "detail": "Gönderilen bilgilerde hatalar var.",
  "errors": { "Grade": ["Lise için sınıf 9-12 arasında olmalı."], "StartsAt": ["..."] }
}
```
- `title` kullanıcıya gösterilebilecek Türkçe mesajdır (409'larda asıl açıklama `title`'dadır).
- `errors` yalnızca doğrulama hatalarında gelir. Anahtarlar PascalCase olabilir (`"Grade"`, `"Availability[1]"`): form alanlarıyla **büyük/küçük harf duyarsız** eşleştirin.

| Kod | Anlamı | Önerilen davranış |
|---|---|---|
| 400 | Doğrulama hatası | Alan altına `errors`, yoksa `detail`/`title` |
| 401 | Giriş yok / token süresi doldu / yasaklandı / hatalı şifre | Token'ı sil, girişe yönlendir (girişte: "E-posta veya şifre hatalı") |
| 403 | Yetki yok (rol uymuyor, gönüllü onaylı değil, hesap yasaklı) | `title`'ı göster |
| 404 | Bulunamadı (veya görme yetkiniz yok) | "Bulunamadı" + geri dön |
| 409 | Durum çakışması (ör. sıra karşı tarafta, kontenjan dolu, saat çakışıyor) | `title`'ı göster, veriyi yeniden çek |
| 423 | 5 hatalı şifre → hesap 5 dk kilitli | `title`'ı göster |
| 429 | Çok fazla istek | "Biraz bekleyin" + `Retry-After` (saniye) |

**Hız sınırları (dakika başına):** tüm API kullanıcı başına 120 · giriş/kayıt IP başına 10 · soru sorma 3 · yazma işlemleri 20 (ders açma, derse kayıt/çıkış, puanlama, profil ve durum güncelleme, özel ders isteği işlemleri, şikâyet, ihtiyaç ilanı, taahhüt) · mentor sohbeti 10.

### 2.5 Önerilen frontend yapısı
Mevcut proje: Vite + React 19 + TypeScript + Tailwind 4 + react-router 7 + @microsoft/signalr. Bu yapıyı koruyun:

```
src/
  api/http.ts          # tek fetch sarmalayıcı: token, ProblemDetails → ApiError, 401 → çıkış
  api/types.ts         # §3'teki tipler (birebir)
  api/endpoints.ts     # §4'teki her endpoint için bir fonksiyon (modül modül gruplu)
  auth/                # AuthContext (kullanıcı + token), guards (RequireRole, GuestOnly)
  realtime/            # RealtimeContext: tek SignalR bağlantısı + olay aboneliği (§5)
  components/          # ortak UI: Button, Card, Badge, Modal, Toast, EmptyState, StatusBadge, Countdown, StarRating...
  lib/                 # format (tarih, durum etiketleri), useCurriculum...
  pages/
    auth/ student/ volunteer/ donor/ admin/ session/ shared/
```
- **Veri çekme:** her sayfa açılışta kendi verisini REST ile çeker; SignalR olayı gelince ilgili listeyi yeniden çeker veya gelen nesneyle state'i günceller. Ek kütüphane şart değil; isterseniz TanStack Query kullanılabilir.
- **Durum etiketleri:** enum → Türkçe etiket ve renk eşlemesini tek yerde tutun (`lib/format.ts`). Etiketler [§8.2](#82-durum-etiketleri)'de.

---

## 3. Tipler (TypeScript)

```ts
// ======================= Enum'lar
type EducationLevel = "Ilkokul" | "Ortaokul" | "Lise";      // İlkokul 1-4, Ortaokul 5-8, Lise 9-12. sınıf
type Role = "Student" | "Volunteer" | "Donor" | "Admin";
type VolunteerApprovalStatus = "Pending" | "Approved" | "Rejected" | "Suspended";
type PresenceStatus = "Offline" | "Available" | "Busy";      // Busy'yi sistem verir, kullanıcı seçemez
type ExpertiseKind = "Curriculum" | "Mentorship";
type DayOfWeek = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
type QuestionStatus = "Created" | "Analyzing" | "Matching" | "Offered" | "InSession"
                    | "Completed" | "NoVolunteer" | "Cancelled";
type SessionType = "Instant" | "Private" | "OpenLesson";
type SessionStatus = "Scheduled" | "Live" | "Completed" | "Cancelled";
type PrivateRequestStatus = "AwaitingVolunteer" | "AwaitingStudent" | "Accepted" | "Rejected" | "Cancelled" | "Expired";
type ProposalParty = "Student" | "Volunteer";
type ComplaintStatus = "Open" | "UnderReview" | "Resolved" | "Dismissed";
type ComplaintReason = "InappropriateLanguage" | "Harassment" | "PersonalInfo" | "NoShow" | "Spam" | "Other";
type ComplaintAction = "None" | "SuspendVolunteer" | "BanUser";
type NeedCategory = "Book" | "Stationery" | "Device" | "Financial" | "Other";
type DonationNeedStatus = "Open" | "PartiallyMet" | "Met" | "Closed";
type PledgeStatus = "Pledged" | "Delivered" | "Cancelled";

// ======================= Ortak
interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number; }

// ======================= Kimlik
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
  availability: AvailabilityInput[]; // en az 1, aynı gün içinde çakışamaz (Türkiye saati)
}
interface ExpertiseInput {
  kind: ExpertiseKind;
  level?: EducationLevel;      // Curriculum için zorunlu
  subject?: string;            // Curriculum için zorunlu; /api/curriculum/subjects?level=... listesinden
  topicCode?: string;          // isteğe bağlı belirli konu; /api/curriculum listesinden
  mentorshipField?: string;    // Mentorship için zorunlu, ör. "Bilgisayar Mühendisliği"
}
interface AvailabilityInput { dayOfWeek: DayOfWeek; startTime: string; endTime: string; } // "HH:mm"

// ======================= Müfredat
interface CurriculumTopic { code: string; level: EducationLevel; grade: number; subject: string; unit: string; topic: string; }

// ======================= Profiller
interface StudentProfile {
  userId: string; fullName: string; email: string;
  level: EducationLevel; grade: number; city: string | null; interests: string | null; needsCaptions: boolean;
}
interface UpdateStudentProfileRequest { level: EducationLevel; grade: number; city?: string; interests?: string; needsCaptions: boolean; }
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

// ======================= Anlık soru
interface SessionInfo {
  id: string; title: string; meetingUrl: string | null;   // Jitsi linki
  volunteerId: string; volunteerName: string; studentId: string; studentName: string;
  captionsEnabled: boolean; startsAt: string; status: SessionStatus;
}
interface Question {
  id: string; text: string; status: QuestionStatus;
  topicCode: string | null; topicName: string | null; subject: string | null;
  difficulty: number | null;           // 1-5 (şimdilik hep aynı çıkabiliyor: ekranda göstermeyin)
  analysisConfidence: number | null;   // 0-1 (ekranda göstermeyin)
  attemptCount: number;                // kaç eğitmene teklif edildi
  createdAt: string; closedAt: string | null;
  session: SessionInfo | null;         // InSession/Completed iken dolu
  hasImage: boolean;                   // fotoğraflı soru: GET /api/questions/{id}/image
}
interface IncomingOffer {              // eğitmenin ekranına düşen çağrı
  offerId: string; questionId: string; text: string;
  topicCode: string | null; topicName: string | null; subject: string | null;
  level: EducationLevel; grade: number; difficulty: number | null;
  studentFirstName: string; needsCaptions: boolean;
  expiresAt: string;                   // bu ana kadar yanıt verilmezse çağrı düşer (30 sn)
  hasImage: boolean;                   // fotoğraflı soru: GET /api/questions/{questionId}/image
}

// ======================= Açık dersler
interface Lesson {
  id: string; title: string; description: string | null;
  topicCode: string | null; topicName: string | null; subject: string | null;
  level: EducationLevel | null; grade: number | null;
  volunteerId: string; volunteerName: string; volunteerRating: number;
  startsAt: string; endsAt: string; capacity: number; enrolledCount: number;
  status: SessionStatus;               // Scheduled → Live → Completed, veya Cancelled
  captionsEnabled: boolean;            // altyazı isteyen bir öğrenci kayıt olunca true
  isEnrolled: boolean;                 // isteği yapan öğrenci kayıtlı mı
  meetingUrl: string | null;           // yalnızca ders Live iken, eğitmene ve kayıtlılara dolu
}                                      // NOT: lesson.id aynı zamanda oturum (oda) Id'sidir
interface CreateLessonRequest {
  title: string;                       // 5-200 karakter
  description?: string;                // en fazla 2000
  topicCode: string;                   // eğitmenin bu kademe+derste yetkinliği olmalı
  startsAt: string;                    // UTC, ileri tarih (en fazla 60 gün sonrası)
  durationMinutes: number;             // 15-180
  capacity: number;                    // 2-100
}
interface LessonEvent { lessonId: string; title: string; startsAt: string; meetingUrl: string | null; }

// ======================= Birebir özel ders / mentorluk randevusu
interface CreatePrivateRequest {
  volunteerId: string;
  kind: ExpertiseKind;                 // "Curriculum": ders anlatımı (topicCode zorunlu) · "Mentorship": kariyer görüşmesi
  topicCode?: string | null;           // gönüllünün o kademe+derste yetkinliği olmalı
  message: string;                     // 10-2000 karakter: ne istediğini anlatır
  startsAt: string;                    // UTC; en az 30 dk, en fazla 30 gün sonrası
  durationMinutes: number;             // 15-120
  note?: string;                       // öneriye not, en fazla 500
}
interface ProposeTimeRequest { startsAt: string; durationMinutes: number; note?: string; }   // karşı teklif
interface Proposal {
  id: string; proposedBy: ProposalParty; startsAt: string; endsAt: string;
  note: string | null;                 // ret/iptal notu da buraya eklenir: "... [Gönüllü: Bu hafta yoğunum]"
  withinAvailability: boolean;         // gönüllünün haftalık müsaitlik saatine uyuyor mu (uymasa da önerilebilir)
  createdAt: string;
}
interface PrivateSession {
  sessionId: string; status: SessionStatus; startsAt: string; endsAt: string; captionsEnabled: boolean;
  meetingUrl: string | null;           // yalnızca Live iken dolu
}
interface PrivateRequest {
  id: string; status: PrivateRequestStatus; kind: ExpertiseKind;
  topicCode: string | null; topicName: string | null; subject: string | null; message: string;
  studentId: string; studentName: string; studentLevel: EducationLevel | null; studentGrade: number | null;
  volunteerId: string; volunteerName: string; volunteerDepartment: string;
  isMyTurn: boolean;                   // isteği yapan kullanıcı şimdi kabul / karşı teklif / ret yapabilir mi
  currentProposal: Proposal;           // geçerli (son) öneri
  proposals: Proposal[];               // eskiden yeniye tüm öneriler (pazarlık geçmişi)
  session: PrivateSession | null;      // kabul edildiyse randevu
  createdAt: string; updatedAt: string;
}

// ======================= Puanlama
interface CreateRatingRequest {
  score: number;                       // 1-5
  comment?: string;                    // en fazla 1000 karakter
  rateeId?: string;                    // öğrenci boş bırakır; eğitmen açık derste öğrenciyi seçer
}
interface Rating { id: string; sessionId: string; raterId: string; rateeId: string; score: number; comment: string | null; createdAt: string; }
interface PendingRating {             // puanlama hatırlatması
  sessionId: string; sessionType: SessionType; title: string; endedAt: string; rateeId: string; rateeName: string;
}
interface VolunteerReview { score: number; comment: string | null; raterFirstName: string; sessionType: SessionType; createdAt: string; }

// ======================= Yapay zeka kariyer mentoru (yalnızca Student)
interface MentorChatMessage { role: "user" | "assistant"; content: string; }   // content: 1-4000 karakter
interface MentorChatRequest { messages: MentorChatMessage[]; }                 // 1-20 mesaj, son mesaj "user"
interface MentorSuggestion {
  volunteerId: string; fullName: string; department: string; university: string | null;
  field: string;                       // neden önerildi (eşleşen bölüm/alan)
  ratingAverage: number; ratingCount: number; presence: PresenceStatus;
}
interface MentorChatReply {
  reply: string;
  suggestedFields: string[];           // en fazla 3 bölüm adı
  suggestedMentors: MentorSuggestion[];// en fazla 3
  source: "llm" | "fallback" | "backend"; // "backend": yapay zeka kapalı, basit cevap
}

// ======================= Yapay zeka soru çözümü (yalnızca Student)
// Fotoğraf: multipart/form-data → alanlar "image" (dosya) ve isteğe bağlı "note" (öğrencinin yazdığı metin, en fazla 2000 karakter)
interface SolveTextRequest { text: string; }   // 3-2000 karakter
interface SolveResult {
  recognizedText: string;              // fotoğraftan okunan soru (düzenlenebilir göster); okunamadıysa ""
  subject: string | null;              // ör. "Matematik"
  answer: string;                      // kısa sonuç; çözülemediyse ""
  explanation: string;                 // adım adım çözüm: Markdown + $formül$
  confident: boolean;                  // false → "Yapay zeka bu çözümden emin değil" uyarısı
  source: string;                      // "gemini" | "llm" | "fallback" | "backend" ("backend": yapay zeka kapalı)
}

// ======================= Şikâyet
interface CreateComplaintRequest {
  reportedUserId: string;
  sessionId?: string | null;           // verilirse iki taraf da o oturumda olmalı
  reason: ComplaintReason;
  description?: string;                // en fazla 2000
}
interface MyComplaint {
  id: string; reportedUserName: string; sessionId: string | null; reason: ComplaintReason;
  description: string | null; status: ComplaintStatus; createdAt: string; resolvedAt: string | null;
}
interface ComplaintUser {             // admin görür
  id: string; fullName: string; email: string; roles: Role[]; isBanned: boolean;
  complaintCount: number;              // bu kişi hakkındaki toplam şikâyet
  volunteerStatus: VolunteerApprovalStatus | null;
}
interface AdminComplaint {
  id: string; reporter: ComplaintUser; reported: ComplaintUser;
  sessionId: string | null; sessionTitle: string | null; sessionType: SessionType | null;
  reason: ComplaintReason; description: string | null; status: ComplaintStatus;
  adminNote: string | null; createdAt: string; resolvedAt: string | null;
}
interface ResolveComplaintRequest { action: ComplaintAction; note?: string; }

// ======================= Bağış
interface CreateNeedRequest { title: string; description?: string; category: NeedCategory; quantity: number; } // başlık 5-200, adet 1-50
interface CreatePledgeRequest { quantity: number; note?: string; }   // adet ≤ kalan, not en fazla 500
interface Need {
  id: string; title: string; description: string | null; category: NeedCategory;
  quantity: number;                    // istenen adet
  pledgedQuantity: number;             // iptal edilmemiş taahhütlerin toplamı
  deliveredQuantity: number;           // teslim alınan
  status: DonationNeedStatus;          // Open → PartiallyMet → Met; Closed (öğrenci/admin kapattı)
  studentFirstName: string;            // gizlilik: soyad yok
  studentLevel: EducationLevel | null; studentGrade: number | null; city: string | null;
  createdAt: string;
  isMine: boolean;                     // öğrencinin kendi ilanı
  pledges: Pledge[];                   // öğrenci (kendi ilanı) ve admin: hepsi · bağışçı: yalnızca kendi taahhütleri
}
interface Pledge {
  id: string; needId: string; needTitle: string;
  donorFirstName: string;              // gizlilik: soyad yok
  quantity: number; note: string | null; status: PledgeStatus; createdAt: string;
}

// ======================= Aktif oturum (sayfa yenileme / başka cihazdan dönüş)
interface ActiveSession {
  sessionId: string; type: SessionType; title: string;
  meetingUrl: string | null; captionsEnabled: boolean; startsAt: string;
  isVolunteer: boolean;                // eğitmen olarak mı katılıyor
  questionId: string | null;           // anlık soru oturumunda: bitirmek için /api/questions/{id}/complete
}

// ======================= Canlı oturum odası (SignalR)
interface RoomMember { userId: string; name: string; role: "Volunteer" | "Student"; canDraw: boolean; }
interface Caption { sessionId: string; speakerId: string; speakerName: string; text: string; isFinal: boolean; at: string; }
interface RoomSnapshot {               // JoinSession dönüşü
  sessionId: string; title: string; role: "Volunteer" | "Student"; canDraw: boolean;
  captionsEnabled: boolean; members: RoomMember[];
  whiteboard: WhiteboardOp[];          // tahtanın şu anki hali (geç katılan için)
  captions: Caption[];                 // son 50 kesin altyazı
}
interface PaceWarning {
  sessionId: string;
  reason: "tooFast" | "captionLag";    // çok hızlı konuşma / altyazı gecikmesi
  wordsPerMinute: number; limit: number; latencyMs: number | null;
}
// Tahta işlemleri. Backend yalnızca type/id/targetId alanlarına bakar, gerisini olduğu gibi iletir.
// Koordinatları 0-1 arası (tahta genişliğine/yüksekliğine oranla) gönderin: farklı ekranlarda aynı görünür.
type WhiteboardOp =
  | { type: "stroke"; id: string; points: number[]; color: string; width: number }   // points: [x1,y1,x2,y2,...]
  | { type: "shape"; id: string; kind: "line" | "arrow" | "rect" | "ellipse"; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { type: "text"; id: string; x: number; y: number; text: string; color: string; size: number }
  | { type: "formula"; id: string; x: number; y: number; latex: string; color: string; size: number } // KaTeX ile çizin
  | { type: "erase"; targetId: string }   // tek öğeyi sil (geri al için de kullanılır)
  | { type: "clear" };                    // tahtayı temizle
// Aynı id ile tekrar gönderilen stroke/shape/text/formula öncekini günceller (ör. formül düzenleme).
```

---

## 4. Endpoint'ler

"Kim" sütunu: **herkes** = giriş gerekmez · **giriş** = herhangi bir rol · **onaylı Volunteer** = admin onaylı ve askıda olmayan gönüllü.

### 4.1 Kimlik ve müfredat
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| POST | `/api/auth/register/student` | herkes | `RegisterStudentRequest` → `AuthResponse` |
| POST | `/api/auth/register/volunteer` | herkes | `RegisterVolunteerRequest` → `AuthResponse` (durum `Pending`) |
| POST | `/api/auth/register/donor` | herkes | `RegisterDonorRequest` → `AuthResponse` |
| POST | `/api/auth/login` | herkes | `LoginRequest` → `AuthResponse` |
| GET | `/api/auth/me` | giriş | → `CurrentUser` |
| GET | `/api/curriculum?level=&grade=&subject=` | herkes | → `CurriculumTopic[]` |
| GET | `/api/curriculum/subjects?level=` | herkes | → `string[]` (ders adları) |

### 4.2 Profiller ve gönüllüler
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| GET / PUT | `/api/students/me` | Student | → `StudentProfile` / `UpdateStudentProfileRequest` → `StudentProfile` |
| GET / PUT | `/api/volunteers/me` | Volunteer (onaysız da) | → `VolunteerProfile` / `UpdateVolunteerProfileRequest` → `VolunteerProfile` |
| PUT | `/api/volunteers/me/presence` | onaylı Volunteer | `{ presence: "Available" \| "Offline" }` → aynısı |
| GET | `/api/volunteers?level=&subject=&mentorshipField=&onlyAvailable=&page=&pageSize=` | giriş | → `PagedResult<VolunteerPublic>` (yalnızca onaylı, yasaklı olmayanlar; müsaitler önce) |
| GET | `/api/volunteers/{id}` | giriş | → `VolunteerPublic` |
| GET | `/api/volunteers/{id}/ratings?page=&pageSize=` | giriş | → `PagedResult<VolunteerReview>` |

### 4.3 Anlık soru
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| POST | `/api/questions` | Student | `{ text, subject? }` (text 10-2000 karakter) → `Question` (aynı anda tek açık soru; dk'da 3). `subject`: isteğe bağlı **ders ipucu** — öğrenci önce yapay zekaya çözdürdüyse `SolveResult.subject`'i gönderin; müfredatta konu bulunamazsa ya da analiz başka dersten bir konu seçerse eğitmen bu derse göre seçilir (ör. "Fizik"; ortaokulda "Fen Bilimleri"ne, "Geometri" "Matematik"e çevrilir) |
| POST | `/api/questions/photo` | Student | `multipart/form-data`: `image` (JPEG/PNG/WEBP, en fazla 5 MB) + isteğe bağlı `text` (en fazla 2000) ve `subject` (ders ipucu, yukarıdaki gibi) → `Question` (`hasImage: true`). Kurallar ve sınır yukarıdakiyle aynı. Metin 10 karakterden kısaysa konu için fotoğraf yapay zekaya okutulur ve `text` okunan soru olur (birkaç saniye sürebilir) |
| GET | `/api/questions/{id}/image` | sahibi / çağrı alan eğitmen / Admin | → resim dosyası (yoksa 404). `<img src>` token gönderemez: `fetch` + `Authorization` ile alıp `URL.createObjectURL(blob)` kullanın |
| GET | `/api/questions/current` | Student | → `Question` veya **204** |
| GET | `/api/questions/{id}` | sahibi / çağrı alan eğitmen / Admin | → `Question` |
| POST | `/api/questions/{id}/cancel` | Student | → `Question` (oturum başlamadan) |
| POST | `/api/questions/{id}/complete` | öğrenci veya eğitmen | → `Question` (oda kapanır: `sessionEnded`) |
| GET | `/api/volunteers/me/offer` | onaylı Volunteer | → `IncomingOffer` veya **204** |
| POST | `/api/offers/{offerId}/accept` | onaylı Volunteer | → `Question` (oturum dolu) |
| POST | `/api/offers/{offerId}/reject` | onaylı Volunteer | → **204** |

### 4.4 Açık dersler
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| GET | `/api/lessons?level=&subject=&topicCode=&onlyAvailable=&page=&pageSize=` | giriş | → `PagedResult<Lesson>` (yaklaşan + canlı, saate göre) |
| GET | `/api/lessons/mine` | Student / Volunteer | → `Lesson[]` (öğrenci: kayıtlı olduğu; eğitmen: açtığı; son 7 gün + yaklaşan) |
| GET | `/api/lessons/{id}` | giriş | → `Lesson` |
| POST | `/api/lessons` | onaylı Volunteer | `CreateLessonRequest` → `Lesson` (en fazla 5 yaklaşan ders; saat çakışması 409) |
| POST | `/api/lessons/{id}/enroll` | Student | → `Lesson` (kontenjan dolu / saat çakışması → 409; en fazla 10 kayıt) |
| DELETE | `/api/lessons/{id}/enroll` | Student | → `Lesson` (yalnızca ders başlamadan) |
| POST | `/api/lessons/{id}/start` | dersin eğitmeni | → `Lesson` (en erken 15 dk önce; kayıtlılara `lessonStarted`) |
| POST | `/api/lessons/{id}/complete` | dersin eğitmeni | → `Lesson` (oda kapanır: `sessionEnded`) |
| POST | `/api/lessons/{id}/cancel` | dersin eğitmeni | → `Lesson` (başlamadan; kayıtlılara `lessonCancelled`) |

### 4.5 Birebir özel ders / mentorluk randevusu
Her değişiklikte **karşı tarafa** SignalR `privateRequestUpdated` (o kişinin gözünden `PrivateRequest`) gider.

| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| POST | `/api/private-requests` | Student | `CreatePrivateRequest` → `PrivateRequest` (durum `AwaitingVolunteer`) |
| GET | `/api/private-requests/mine?active=` | Student / Volunteer | → `PrivateRequest[]` (öğrenci: gönderdikleri, gönüllü: aldıkları; son 30 gün, yeniden eskiye). `active=true`: bekleyenler + yaklaşan/canlı randevular |
| GET | `/api/private-requests/{id}` | iki taraf | → `PrivateRequest` |
| POST | `/api/private-requests/{id}/accept` | sırası gelen taraf (`isMyTurn`) | → `PrivateRequest` (`Accepted`, `session` dolu, `Scheduled`) |
| POST | `/api/private-requests/{id}/counter` | sırası gelen taraf | `ProposeTimeRequest` → `PrivateRequest` (sıra karşıya geçer) |
| POST | `/api/private-requests/{id}/reject` | Volunteer (bekleyen istek) | `{ note?: string }` (gövde isteğe bağlı) → `PrivateRequest` (`Rejected`) |
| POST | `/api/private-requests/{id}/cancel` | Student: bekleyen isteği geri çeker · iki taraf: başlamamış randevuyu iptal eder | `{ note?: string }` → `PrivateRequest` (`Cancelled`) |
| POST | `/api/private-requests/{id}/start` | onaylı Volunteer (randevunun gönüllüsü) | → `PrivateRequest` (`session.status = Live`, `meetingUrl` dolu; en erken 15 dk önce) |
| POST | `/api/private-requests/{id}/complete` | onaylı Volunteer | → `PrivateRequest` (`session.status = Completed`; oda kapanır: `sessionEnded`) |

Kurallar (backend uygular, frontend hata `title`'ını gösterir):
- Öğrencinin aynı anda en fazla **3 bekleyen** isteği olur; aynı gönüllüyle tek açık istek/randevu.
- Bir istekte en fazla **6 öneri** (ilk öneri + 5 karşı teklif).
- Kabulde saat çakışması kontrol edilir (gönüllünün veya öğrencinin başka dersi varsa 409 → karşı teklif verin).
- Son önerinin saati geçen bekleyen istek kendiliğinden `Expired` olur.
- Altyazı isteyen öğrencinin randevusunda `captionsEnabled = true`.

### 4.6 Oturum ve puanlama
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| GET | `/api/sessions/active` | giriş | → `ActiveSession` veya **204**. Sayfa yenilenince odaya dönmek için (üç oturum türü için de) |
| POST | `/api/sessions/{sessionId}/ratings` | oturumun öğrencisi / eğitmeni | `CreateRatingRequest` → `Rating` (bitişten sonra 7 gün, kişi başı bir kez) |
| GET | `/api/ratings/pending` | giriş | → `PendingRating[]` |

### 4.7 Yapay zeka kariyer mentoru
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| POST | `/api/mentor/chat` | Student | `MentorChatRequest` → `MentorChatReply` (dk'da 10; cevap 3-60 sn sürebilir, uzun cevaplar Markdown) |

### 4.7.1 Yapay zeka soru çözümü
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| POST | `/api/solver/photo` | Student | `multipart/form-data`: `image` (JPEG/PNG/WEBP, en fazla 5 MB), isteğe bağlı `note` → `SolveResult` |
| POST | `/api/solver/text` | Student | `SolveTextRequest` → `SolveResult` (yazılı soru ya da okunan metni düzeltip tekrar çözdürme) |

Soru sor sayfasındaki **[Yapay zekaya çözdür]** butonu bunları kullanır ([7.3](#73-öğrenci-ana-sayfa-ve-soru-sor)); ayrı sayfa yok. Fotoğraf varsa `photo` (yazılan metin `note` alanında), yoksa `text`. İkisi birlikte kullanıcı başına **dakikada 5** istek; cevap 10-60 sn sürebilir. Hatalar: `400` (dosya yok/boş, desteklenmeyen tür — tür uzantıya değil içeriğe bakılarak belirlenir; metin kısa/uzun), `413` (5 MB üstü), `429`. `Content-Type` başlığını elle yazmayın, `FormData` kullanın.

### 4.8 Şikâyet
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| GET | `/api/complaints/reasons` | herkes | → `ComplaintReason[]` |
| POST | `/api/complaints` | Student / Volunteer / Donor | `CreateComplaintRequest` → `MyComplaint` |
| GET | `/api/complaints/mine` | Student / Volunteer / Donor | → `MyComplaint[]` |

Kurallar: kendini şikâyet edemez; `sessionId` verilirse iki taraf o oturumda olmalı, verilmezse daha önce bir oturumda, özel ders isteğinde veya bağışta karşılaşmış olmalı (yoksa 400); aynı kişi + oturum için incelenen şikâyet varken tekrar 409; günde en fazla 5 (429).

### 4.9 Bağış
| Metot | Yol | Kim | Gövde → Cevap |
|---|---|---|---|
| GET | `/api/donations/needs?category=&level=&city=&page=&pageSize=` | Donor / Admin | → `PagedResult<Need>` (yalnızca `Open` ve `PartiallyMet`) |
| GET | `/api/donations/needs/{id}` | Donor / Admin / sahibi öğrenci | → `Need` |
| POST | `/api/donations/needs` | Student | `CreateNeedRequest` → `Need` (en fazla 3 açık ilan) |
| GET | `/api/donations/needs/mine` | Student | → `Need[]` (tüm taahhütleriyle) |
| POST | `/api/donations/needs/{id}/close` | sahibi Student / Admin | → `Need` (`Closed`) |
| POST | `/api/donations/needs/{id}/pledges` | Donor | `CreatePledgeRequest` → `Pledge` (öğrenciye `donationUpdated`) |
| GET | `/api/donations/pledges/mine` | Donor | → `Pledge[]` |
| POST | `/api/donations/pledges/{id}/cancel` | Donor (kendi, teslim edilmemiş) | → `Pledge` (öğrenciye `donationUpdated`) |
| POST | `/api/donations/pledges/{id}/delivered` | Student (ilan sahibi) | → `Pledge` (`Delivered`) |

Para, adres ve telefon platformdan **geçmez**; teslimatı koordine eden bir adım da sistemde yok (taahhüt yalnızca kayıttır). Ekranda adres/telefon alanı **koymayın**; bilgi metni olarak "Teslimat platform dışında, okul veya platform ekibi aracılığıyla ayarlanır" yazabilirsiniz.

### 4.10 Admin
| Metot | Yol | Gövde → Cevap |
|---|---|---|
| GET | `/api/admin/volunteers?status=Pending&page=&pageSize=` | → `PagedResult<VolunteerProfile>` |
| GET | `/api/admin/volunteers/{id}` | → `VolunteerProfile` |
| POST | `/api/admin/volunteers/{id}/approve` \| `reject` \| `suspend` | `{ note?: string }` (gövde isteğe bağlı) → `VolunteerProfile` |
| GET | `/api/admin/complaints?status=&page=&pageSize=` | → `PagedResult<AdminComplaint>` (önce açık/incelenenler) |
| GET | `/api/admin/complaints/{id}` | → `AdminComplaint` |
| POST | `/api/admin/complaints/{id}/review` | → `AdminComplaint` (`Open` → `UnderReview`) |
| POST | `/api/admin/complaints/{id}/resolve` | `ResolveComplaintRequest` → `AdminComplaint` (`Resolved`) |
| POST | `/api/admin/complaints/{id}/dismiss` | `{ note?: string }` → `AdminComplaint` (`Dismissed`) |
| POST | `/api/admin/users/{id}/unban` | → `ComplaintUser` |
| GET | `/api/donations/needs` ve `/needs/{id}`, POST `/needs/{id}/close` | Admin de kullanabilir (uygunsuz ilanı kapatmak için) |

---

## 5. Anlık bildirimler ve oturum odası (SignalR)

Tek bağlantı, girişten hemen sonra açılır, çıkışta kapanır.

```ts
import * as signalR from "@microsoft/signalr";

const conn = new signalR.HubConnectionBuilder()
  .withUrl(`${API_URL}/hubs/notifications`, { accessTokenFactory: () => token })
  .withAutomaticReconnect()
  .build();
await conn.start();
```

### 5.1 Olaylar

| Olay | Yük | Kime | Ne zaman | Frontend ne yapar |
|---|---|---|---|---|
| `questionOffered` | `IncomingOffer` | eğitmen | Soru bu eğitmene düştü | Gelen çağrı penceresi (sesli/titreşimli) |
| `offerWithdrawn` | `{ offerId, reason: "timeout" \| "cancelled" }` | eğitmen | Çağrı süresi doldu / öğrenci iptal etti | Pencereyi kapat; timeout'ta "Çağrıyı kaçırdınız" |
| `questionUpdated` | `Question` | öğrenci (bitişte eğitmen de) | Sorunun durumu değişti | Soru durum ekranını güncelle |
| `presenceChanged` | `{ presence }` | eğitmen | Sistem eğitmeni Busy/Available/Offline yaptı | Durum anahtarını güncelle |
| `lessonStarted` | `LessonEvent` | dersin kayıtlı öğrencileri | Açık ders başladı (`meetingUrl` dolu) | Bildirim: "Ders başladı" + [Derse gir] |
| `lessonCancelled` | `LessonEvent` | dersin kayıtlı öğrencileri | Ders iptal edildi | Bildirim + listeyi yenile |
| `privateRequestUpdated` | `PrivateRequest` | isteğin karşı tarafı | Yeni istek, karşı teklif, kabul, ret, iptal, randevu başladı/bitti | Toast + istekler listesini/sayacını güncelle. `status = Accepted` ve `session.status = Live` ise öğrenciye "Randevunuz başladı" + [Görüşmeye katıl] |
| `donationUpdated` | `Need` | ilan sahibi öğrenci | İlanına taahhüt geldi / taahhüt iptal edildi | Toast: "İhtiyacınız için bağış sözü verildi" + ilanı güncelle |
| `sessionEnded` | `{ sessionId }` | odadakiler | Oturum bitti (üç tür de) | Odayı kapat → puanlama penceresi |

### 5.2 Oturum odası (aynı bağlantı)

Görüşme ekranı açılınca odaya katılın. Oda Id'si = **oturum Id'si**: anlık soruda `question.session.id`, açık derste `lesson.id`, randevuda `privateRequest.session.sessionId`, genel olarak `activeSession.sessionId`. Yalnızca oturumun eğitmeni ve katılımcı öğrencileri, oturum **Live** iken girebilir.

```ts
const room: RoomSnapshot = await conn.invoke("JoinSession", sessionId);   // tahtayı ve son altyazıları çiz

conn.on("roomMembers", (e: { sessionId: string; members: RoomMember[] }) => { /* kimler odada */ });
conn.on("captionReceived", (c: Caption) => { /* isFinal=false: ara sonuç (son satırı güncelle), true: kesinleşti */ });
conn.on("whiteboardOp", (e: { sessionId: string; by: string; op: WhiteboardOp }) => { /* tahtaya uygula */ });
conn.on("drawPermissionChanged", (e: { sessionId: string; studentId: string; canDraw: boolean }) => {});
conn.on("paceWarning", (w: PaceWarning) => { /* yalnızca eğitmene: "Biraz yavaşlayın" */ });
conn.on("sessionEnded", (e: { sessionId: string }) => { /* odayı kapat, puanlamaya geç */ });

await conn.invoke("SendCaption", sessionId, text, isFinal, latencyMs /* veya null */);
await conn.invoke("DrawWhiteboard", sessionId, op);                       // gönderen kendi tahtasına kendisi çizer
await conn.invoke("SetDrawPermission", sessionId, studentId, true);       // yalnızca eğitmen
await conn.invoke("LeaveSession", sessionId);                             // ekrandan çıkarken
```

| Metot | Kim | Kural |
|---|---|---|
| `JoinSession(sessionId)` | eğitmen + katılımcı öğrenciler | Oturum Live değilse veya üye değilseniz hata |
| `SendCaption(sessionId, text, isFinal, latencyMs)` | odadaki herkes | En fazla 500 karakter, saniyede 5 |
| `DrawWhiteboard(sessionId, op)` | eğitmen + kalem yetkisi verilen öğrenci | Tek işlem en fazla 16 KB, saniyede 30; tahtada en fazla 3000 öğe |
| `SetDrawPermission(sessionId, studentId, canDraw)` | eğitmen | Varsayılan: yalnızca eğitmen yazar |

- Hatalar `invoke` içinde istisna olarak gelir (`HubException`, Türkçe mesaj): `try { ... } catch (e) { toast(e.message) }`.
- Gönderen kendi `captionReceived` / `whiteboardOp` olaylarını **almaz**; kendi ekranına kendisi uygular.
- Yeniden bağlanınca (`onreconnected`) `JoinSession`'ı tekrar çağırıp tahtayı anlık görüntüden yeniden çizin.
- **Konuşma hızı uyarısı:** eğitmenin kesin altyazılarından son 20 sn'de dakikada 150 kelime aşılırsa (`tooFast`) veya gönderilen `latencyMs` 3000'i aşarsa (`captionLag`) eğitmene `paceWarning` gelir (en fazla 15 sn'de bir).

### 5.3 Bağlantı koparsa / sayfa yenilenirse
Durumu REST ile toparlayın (tarayıcıda oturum Id'si saklamaya gerek yok):
- Herkes: `GET /api/sessions/active` → 200 ise "Devam eden oturumunuz var" bandı + [Odaya dön].
- Öğrenci: `GET /api/questions/current`, `GET /api/private-requests/mine?active=true`.
- Eğitmen: `GET /api/volunteers/me` (presence), `GET /api/volunteers/me/offer`, `GET /api/private-requests/mine?active=true`.

---

## 6. Sayfa haritası

Girişten sonra: Student → `/student`, Volunteer → `/volunteer` (onaylı değilse durum ekranı), Donor → `/donor`, Admin → `/admin`.

| Yol | Rol | Sayfa | Bölüm |
|---|---|---|---|
| `/` | misafir | Animasyonlu tanıtım sayfası (giriş yapmışsa kendi ana sayfasına yönlenir) | — |
| `/login`, `/register` | misafir | Giriş, kayıt (Öğrenci / Gönüllü / Bağışçı; `state.role` ile sekme seçili açılır) | [7.1](#71-giriş-ve-kayıt) |
| `/student` | Student | Ana sayfa: soru sor + kısayollar | [7.3](#73-öğrenci-ana-sayfa-ve-soru-sor) |
| `/student/lessons` | Student | Açık dersler + derslerim | [7.5](#75-açık-dersler) |
| `/student/volunteers` | Student | Gönüllüleri incele | [7.4](#74-gönüllüleri-incele-ve-profil) |
| `/student/volunteers/:id` | Student | Gönüllü profili + [Birebir ders iste] | [7.4](#74-gönüllüleri-incele-ve-profil) |
| `/student/requests` | Student | Birebir isteklerim ve randevularım | [7.6](#76-birebir-özel-ders--mentorluk-randevusu) |
| `/student/mentor` | Student | Yapay zeka kariyer mentoru | [7.8](#78-kariyer-mentoru) |
| `/student/needs` | Student | İhtiyaç ilanlarım | [7.9](#79-bağış) |
| `/student/profile` | Student | Profilim | [7.10](#710-profil-sayfaları) |
| `/volunteer` | Volunteer | Panel: durum anahtarı, gelen çağrı, bugünkü randevular/dersler | [7.2](#72-gönüllü-onay-durumu), [7.3](#73-öğrenci-ana-sayfa-ve-soru-sor) |
| `/volunteer/lessons` | Volunteer | Derslerim + ders aç | [7.5](#75-açık-dersler) |
| `/volunteer/requests` | Volunteer | Gelen birebir istekler ve randevular | [7.6](#76-birebir-özel-ders--mentorluk-randevusu) |
| `/volunteer/profile` | Volunteer | Profilim (yetkinlik, müsaitlik, puan ve yorumlarım) | [7.10](#710-profil-sayfaları) |
| `/session/:sessionId` | Student, Volunteer | Oturum odası (üç tür için tek sayfa) | [7.7](#77-oturum-odası) |
| `/donor` | Donor | İhtiyaç ilanları | [7.9](#79-bağış) |
| `/donor/pledges` | Donor | Taahhütlerim | [7.9](#79-bağış) |
| `/admin` | Admin | Gönüllü başvuruları | [7.11](#711-admin-paneli) |
| `/admin/complaints` | Admin | Şikâyetler | [7.11](#711-admin-paneli) |
| `/admin/needs` | Admin | İhtiyaç ilanları (denetim) | [7.11](#711-admin-paneli) |
| `/complaints` | Student, Volunteer, Donor | Şikâyetlerim | [7.12](#712-şikâyet) |

**Üst menü:**
- Öğrenci: Soru sor · Dersler · Gönüllüler · İsteklerim (bekleyen sayısı rozeti) · Kariyer mentoru · İhtiyaçlarım · Profilim
- Gönüllü: Panel · Derslerim · İstekler (sırası bende olan sayısı rozeti) · Profilim
- Bağışçı: İhtiyaçlar · Taahhütlerim
- Admin: Başvurular · Şikâyetler (açık sayısı rozeti) · İhtiyaçlar
- Hepsinde sağ üstte kullanıcı adı, [Çıkış]; menüde "Şikâyetlerim" (admin hariç) kullanıcı menüsünde.

**Her sayfanın üstünde (Student/Volunteer):** `GET /api/sessions/active` 200 dönerse "Devam eden bir oturumunuz var → [Odaya dön]" bandı.

---

## 7. Ekranlar ve akışlar

### 7.1 Giriş ve kayıt
- Tek giriş ekranı; kayıtta üç seçenek: Öğrenci / Gönüllü / Bağışçı.
- **Öğrenci kaydı:** kademe seçilince sınıf seçenekleri daralsın (İlkokul 1-4, Ortaokul 5-8, Lise 9-12). Şehir (bağış ilanlarında görünür), ilgi alanları (kariyer mentoru kullanır), "Duyma engelim var, altyazı istiyorum" onay kutusu = `needsCaptions`.
- **Gönüllü kaydı:** iki çok satırlı bölüm:
  - Yetkinlikler: her satırda tür. "Ders" → kademe + ders (`/api/curriculum/subjects?level=`) + isteğe bağlı konu (`/api/curriculum?level=&subject=`). "Mentorluk" → serbest metin alan (ör. "Tıp").
  - Müsaitlik: gün + başlangıç + bitiş (Türkiye saati). Bunlar birebir randevu önerilerinde "müsait saat" rozeti için kullanılır.
  - Bio alanı önemli: yapay zeka eşleştirmesi bio'yu da kullanır; "Kendinizi ve nasıl anlattığınızı birkaç cümleyle yazın" ipucu.
- Kayıttan sonra token gelir; gönüllü doğrudan onay durumu ekranına gider.

### 7.2 Gönüllü onay durumu
| `volunteerStatus` | Gösterilecek |
|---|---|
| `Pending` | "Başvurunuz inceleniyor." Profil düzenlenebilir; çağrı, ders, istek yok. |
| `Approved` | Gönüllü paneli |
| `Rejected` | "Başvurunuz reddedildi" + `reviewNote` |
| `Suspended` | "Hesabınız askıya alındı" + `reviewNote` (şikâyet sonucu da olabilir) |

### 7.3 Öğrenci ana sayfa ve soru sor
**Öğrenci ana sayfası (`/student`) — tek sayfada soru sor:** ayrı "Fotoğrafla çöz" sayfası **yok**; yazı ve fotoğraf aynı kutuda, iki yol iki butonla seçilir.
- **Soru kutusu:** metin alanı (en fazla 2000 karakter) + altında fotoğraf alanı: [Fotoğraf çek] (`<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment">`), [Galeriden seç], masaüstünde sürükle-bırak. Fotoğraf eklenince küçük önizleme + [Kaldır]. Göndermeden önce tarayıcıda küçültün (uzun kenar ~1600 px, JPEG kalite ~0.85; canvas) — hız ve 5 MB sınırı için.
- Bilgi notu: "Fotoğrafın yapay zeka servisine ve sorunu kabul eden eğitmene gösterilir. Yüzünü veya kişisel bilgilerini içeren fotoğraf yükleme."
- **İki buton** (metin ≥ 10 karakter **ya da** fotoğraf varsa aktif; yapay zeka için metin ≥ 3 karakter yeter):
  - **[Gönüllü eğitmen bul]** → fotoğraf varsa `POST /api/questions/photo` (`image` + `text`), yoksa `POST /api/questions` → aşağıdaki soru akışı. Öğrenci önce yapay zekaya çözdürdüyse `text` = yazdığı metin + (düzeltilmiş) `recognizedText`, `subject` = `SolveResult.subject`: eşleştirme fotoğraftaki soruya göre yapılır ve backend fotoğrafı ikinci kez okutmaz.
  - **[Yapay zekaya çözdür]** → fotoğraf varsa `POST /api/solver/photo` (`image` + `note` = yazılan metin), yoksa `POST /api/solver/text` → aynı sayfada çözüm kartı (aşağıda).
- Metin ve fotoğraf iki yol arasında **sayfa state'inde kalır**: öğrenci bir yoldan diğerine geçerken hiçbir şeyi yeniden girmez.
- Altında kartlar: Puanlanmayı bekleyen oturumlar (`GET /api/ratings/pending`), sıradaki randevum (`/api/private-requests/mine?active=true`), yaklaşan derslerim (`/api/lessons/mine`).

**Soru akışı:**
```
[Soru yaz] → POST /api/questions
  Analyzing/Matching  → "Sorun analiz ediliyor..." (kısa sürer)
  Offered             → "Eğitmen aranıyor... (attemptCount. eğitmen)" — konu: topicName (subject)
  InSession           → "Eğitmen bağlandı: session.volunteerName" + [Görüşmeye katıl] → /session/{session.id}
  NoVolunteer         → "Şu an uygun eğitmen bulunamadı. İstersen yapay zekaya çözdürebilirsin."
                        + [Yapay zekaya çözdür] (aynı metin/fotoğrafla) [Tekrar dene] [Açık derslere bak] [Birebir ders iste]
  Completed           → teşekkür + puanlama penceresi
  Cancelled           → soru ekranına dön
```
- Aynı anda tek açık soru (409). Sayfa açılınca `GET /api/questions/current` ile açık soru varsa durum ekranını göster.
- `topicName` göster ("Yapay zeka sorunu **Oran ve Orantı** konusu olarak belirledi"); `difficulty`/`analysisConfidence` gösterme.
- Oturum başlamadan [İptal] → `POST /api/questions/{id}/cancel`.
- Eğitmen ararken bekleme ekranında da küçük bir bağlantı: "Beklemek istemiyor musun? [Yapay zekaya çözdür]" (önce soruyu iptal etmesi gerekmez; ikisi ayrı çalışır).

**Yapay zeka çözüm kartı** (aynı sayfada, soru kutusunun altında):
- Bekleme 10-60 sn: "Soru çözülüyor..." göstergesi; butonlar pasif.
- Fotoğraflıysa **"Okunan soru"** kutusu düzenlenebilir (`recognizedText`) + [Düzelttim, tekrar çöz] → `POST /api/solver/text`.
- `subject` etiketi, `answer` vurgulu kutu, altında `explanation` (Markdown + KaTeX; `react-markdown` + `remark-math` + `rehype-katex`, ham HTML kapalı).
- `confident === false` → sarı uyarı: "Yapay zeka bu çözümden emin değil." `source === "backend"` → "Yapay zeka şu an çevrimdışı" (açıklama metni zaten bunu söyler).
- Kartın altında: "Bu çözüm yapay zeka tarafından üretildi, hatalı olabilir." + **"Hâlâ anlamadın mı? [Gönüllü eğitmen bul]"** → aynı metin ve fotoğrafla eğitmen akışı.
- Hata: `400`/`413` → alanın altında backend'in `title` mesajı; `429` → "Biraz bekleyip tekrar dene."

**Gönüllü paneli (`/volunteer`):**
- Üstte **müsaitlik anahtarı**: Available ↔ Offline (`PUT /api/volunteers/me/presence`). `Busy` iken devre dışı ("Oturumdasınız").
- **Gelen çağrı penceresi** (`questionOffered`, sayfa açılışında `GET /api/volunteers/me/offer`): soru metni, `hasImage` ise fotoğraf (`GET /api/questions/{questionId}/image`, tıklayınca büyür), konu, sınıf, öğrencinin adı, altyazı rozeti, `expiresAt`'e göre geri sayım, [Kabul et] [Reddet].
  - Kabul → `POST /api/offers/{offerId}/accept` → `/session/{question.session.id}`.
  - Reddet → `POST /api/offers/{offerId}/reject`.
  - Süre dolarsa `offerWithdrawn(timeout)` gelir ve eğitmen **Offline** yapılır: "Çağrıyı kaçırdınız, tekrar müsait olmak için anahtarı açın."
  - 409 → çağrı artık geçerli değil: pencereyi kapat.
- Altında: "Sırası bende olan istekler" (`/api/private-requests/mine?active=true` içinde `isMyTurn`), bugünkü randevular ve dersler (her birinde saat gelince [Başlat]).

### 7.4 Gönüllüleri incele ve profil
- `GET /api/volunteers` filtreli liste (kademe, ders, mentorluk alanı, sadece müsaitler). Kartta ad, bölüm, üniversite, meslek, puan (★ 4.7 · 3 değerlendirme), yetkinlik etiketleri, müsaitlik rozeti.
- Profil (`GET /api/volunteers/{id}`): bio, yetkinlikler, haftalık müsaitlik tablosu, yorumlar (`GET /api/volunteers/{id}/ratings`).
- Butonlar: **[Birebir ders iste]** (Curriculum yetkinliği varsa) ve **[Mentorluk görüşmesi iste]** (Mentorship yetkinliği varsa) → [7.6](#76-birebir-özel-ders--mentorluk-randevusu)'daki form.

### 7.5 Açık dersler
- **Öğrenci (`/student/lessons`):** liste (`GET /api/lessons`, filtre: kademe, ders, sadece boş yer olanlar). Kartta başlık, konu, eğitmen ve puanı, tarih-saat, `enrolledCount/capacity` çubuğu, altyazı rozeti. [Katıl] / [Kaydımı sil]. "Derslerim" sekmesi (`GET /api/lessons/mine`). Ders `Live` olunca kartta [Derse gir] → `/session/{lesson.id}`; `lessonStarted` bildirimi.
- **Eğitmen (`/volunteer/lessons`):** "Ders aç" formu: başlık, açıklama, konu (yetkinlik kademe/derslerinden `GET /api/curriculum`), tarih-saat, süre, kontenjan. "Derslerim": [Başlat] (en erken 15 dk önce; öncesinde buton pasif + "15 dk kala açılır"), [İptal et], canlıyken [Derse gir] ve [Dersi bitir]. Ders canlıyken eğitmen `Busy` olur, anlık soru çağrısı almaz.

### 7.6 Birebir özel ders / mentorluk randevusu
Öğrenci bir gönüllüden belirli bir saat için ders veya mentorluk görüşmesi ister; saat uymazsa taraflar **karşı teklif** ile pazarlık eder ("19:00 olmaz, 21:00 olur"); biri kabul edince randevu oluşur.

**Durum makinesi:**
```
                 öğrenci gönderir
                        ↓
              ┌─ AwaitingVolunteer ─┐  (sıra gönüllüde)
  gönüllü     │         ↑ öğrenci   │  gönüllü
  kabul       │  karşı  │ karşı     │  reddeder → Rejected
              │  teklif ↓ teklif    │
              └── AwaitingStudent ──┘  (sıra öğrencide)
                        ↓ sırası gelen kabul eder
                     Accepted  → session: Scheduled → (gönüllü başlatır) Live → (gönüllü bitirir) Completed
  Bekleyen istek: öğrenci geri çeker → Cancelled · son önerinin saati geçer → Expired
  Kabul edilmiş, başlamamış randevu: iki taraf da iptal edebilir → Cancelled (session: Cancelled)
```

**İstek formu (gönüllü profilinden, modal):**
- Tür: "Ders anlatımı" (`Curriculum`) / "Mentorluk görüşmesi" (`Mentorship`) — yalnızca gönüllünün sahip olduğu türler.
- Ders anlatımıysa konu seçimi: gönüllünün yetkinlik kademe/derslerine göre `GET /api/curriculum?level=&subject=`.
- Mesaj (10-2000): "Neyi anlamadığını kısaca yaz."
- Tarih-saat + süre (15/30/45/60/90/120 dk). Gönüllünün haftalık müsaitlik saatlerini formun yanında gösterin ve o saatleri önerin ("Pzt 19:00-22:00"). Saat en az 30 dk sonra olmalı.
- İsteğe bağlı not.
- Gönder → `POST /api/private-requests` → "İsteğin gönderildi, gönüllünün yanıtı bekleniyor."

**İsteklerim / Gelen istekler sayfası (`/student/requests`, `/volunteer/requests`):**
- Sekmeler: "Bekleyenler" (`AwaitingVolunteer`, `AwaitingStudent`), "Randevular" (`Accepted`), "Geçmiş" (`Rejected`, `Cancelled`, `Expired`, biten randevular). Veri: `GET /api/private-requests/mine`.
- Kartta: karşı tarafın adı (öğrenci için gönüllü adı + bölümü; gönüllü için öğrenci adı + kademe/sınıf), tür ve konu, mesaj, **geçerli öneri** (tarih-saat, süre, kim önerdi, not), `withinAvailability === false` ise "Gönüllünün müsait saatleri dışında" uyarı rozeti, durum etiketi.
- `isMyTurn === true` ise kartta vurgulu: [Kabul et] [Başka saat öner] (+ gönüllüde [Reddet]). `isMyTurn === false` ise "Karşı tarafın yanıtı bekleniyor".
- [Başka saat öner] → küçük form (tarih-saat, süre, not) → `POST /{id}/counter`.
- Pazarlık geçmişi: `proposals` listesini sohbet gibi gösterin ("Öğrenci: Çar 19:00 (30 dk) — Akşam uygun" / "Gönüllü: Çar 21:00 (45 dk) — 19:00'da dersim var").
- Öğrencide bekleyen istekte [İsteği geri çek] → `POST /{id}/cancel`.
- **Randevu kartı** (`Accepted`): tarih-saat, geri sayım, altyazı rozeti, [Randevuyu iptal et] (başlamadan, iki taraf).
  - Gönüllüde: saat gelince [Başlat] (`POST /{id}/start`, en erken 15 dk önce) → `/session/{session.sessionId}`. Canlıyken [Odaya gir], [Bitir] (`POST /{id}/complete`).
  - Öğrencide: `session.status === "Live"` ise [Görüşmeye katıl] → `/session/{session.sessionId}`. `privateRequestUpdated` ile anında gelir.
- `privateRequestUpdated` gelince ilgili kartı gelen nesneyle değiştirin ve toast gösterin ("Ayşe Yılmaz yeni bir saat önerdi", "Randevunuz onaylandı", "Randevunuz başladı").

### 7.7 Oturum odası
Üç oturum türü aynı sayfayı kullanır: `/session/:sessionId`. Sayfa açılınca `GET /api/sessions/active` ile türü, rolü ve `meetingUrl`'i alın; sonra `JoinSession(sessionId)`.

- **Yerleşim:** solda görüntü (Jitsi), sağda **dijital tahta**, altta **canlı altyazı** şeridi; üstte başlık, odadakiler, [Oturumu bitir] (yalnızca bitirebilen kişi) ve [Şikâyet et] (küçük, menü içinde).
- **Soru fotoğrafı:** anlık soru oturumunda (`questionId` dolu) `GET /api/questions/{questionId}` → `hasImage` ise fotoğrafı (`/image`) tahtanın yanında açılır bir panelde gösterin; eğitmen isterse tahtaya bakarak anlatır.
- **Görüntü:** `meetingUrl` bir Jitsi odasıdır. Jitsi IFrame API (`https://meet.jit.si/external_api.js`) ile sayfaya gömün; kullanıcının görünen adını verin.
- **Tahta:** HTML canvas. Kalem, düz çizgi/ok/dikdörtgen/elips, yazı, **formül** (LaTeX girilir, KaTeX ile çizilir; isterseniz MathLive ile görsel formül editörü), silgi, temizle, geri al (son öğe için `erase`), renk ve kalınlık. Kalem çizgisini kalem kalkınca tek `stroke` olarak (uzun çizgide 100 ms'de bir aynı `id` ile güncelleyerek) gönderin. Öğrencide tahta salt okunur; eğitmen üye listesinden "kalem ver" ile yetki verir (`SetDrawPermission`).
- **Altyazı:** `captionsEnabled` true ise eğitmenin tarayıcısında konuşma tanıma çalışır: Web Speech API (`webkitSpeechRecognition`, `lang = "tr-TR"`, `continuous = true`, `interimResults = true`; Chrome/Edge). Her sonucu `SendCaption` ile gönderin; ara sonuçta `isFinal=false`. `latencyMs`: bir cümlenin ilk ara sonucu ile kesin sonucu arasındaki süre. Öğrencide altyazı şeridi büyük ve yüksek kontrastlı.
- **Eğitmene uyarı:** `paceWarning` → ekranın üstünde 5 sn'lik bant: `tooFast` → "Biraz yavaşlayın, altyazı geride kalıyor (dakikada {wordsPerMinute} kelime)"; `captionLag` → "Altyazı gecikiyor, cümleler arasında kısa duraklar verin".
- **Bitirme düğmesi türe göre:**
  | Tür | Kim | Çağrı |
  |---|---|---|
  | `Instant` | öğrenci veya eğitmen | `POST /api/questions/{activeSession.questionId}/complete` |
  | `Private` | eğitmen | `POST /api/private-requests/{id}/complete` (istek Id'si: `GET /api/private-requests/mine?active=true` içinde `session.sessionId` eşleşen) |
  | `OpenLesson` | eğitmen | `POST /api/lessons/{sessionId}/complete` |
- **Bitiş:** `sessionEnded` gelince `LeaveSession`, Jitsi'yi kapat, puanlama penceresi ([7.13](#713-puanlama)).

### 7.8 Kariyer mentoru
- "Kariyer mentoru" sayfası: sohbet balonları + mesaj kutusu. Geçmişi **frontend tutar** (state veya `sessionStorage`); her gönderimde son 20 mesajı yollayın, cevabı `assistant` rolüyle ekleyin.
- Cevap 3-60 sn sürebilir: "Mentor yazıyor..." göstergesi; cevap gelene kadar gönder pasif.
- `reply` **Markdown** olabilir (başlık, liste, tablo; ör. haftalık çalışma programı): `react-markdown` + `remark-gfm`, formüller için `remark-math` + `rehype-katex`. Ham HTML'e izin vermeyin.
- [Yeni sohbet] butonu: geçmişi (state / `sessionStorage`) temizler.
- Cevabın altında `suggestedFields` etiketleri ve `suggestedMentors` kartları (ad, bölüm, üniversite, puan, `field` = "neden önerildi", müsaitse rozet). Kartta [Profili gör] → `/student/volunteers/{id}` ve **[Mentorluk görüşmesi iste]** → [7.6](#76-birebir-özel-ders--mentorluk-randevusu) formu `kind: "Mentorship"` ile.
- `source === "backend"` ise küçük not: "Yapay zeka mentoru şu an çevrimdışı, basit öneriler gösteriliyor."
- İlk açılışta örnek sorular: "Hangi bölüm bana uygun?", "Bilgisayar mühendisliği nasıl bir bölüm?", "Sayısal mı eşit ağırlık mı seçmeliyim?"

### 7.9 Bağış
**Öğrenci: İhtiyaçlarım (`/student/needs`)**
- Liste: `GET /api/donations/needs/mine`. Kartta başlık, kategori ikonu, `pledgedQuantity/quantity` ilerleme çubuğu, durum etiketi, teslim alınan adet.
- Taahhütler (`pledges`): bağışçının adı, adet, not, durum. `Pledged` olanlarda **[Teslim aldım]** → `POST /api/donations/pledges/{id}/delivered`.
- [Yeni ihtiyaç] formu: başlık, kategori (Kitap / Kırtasiye / Cihaz / Maddi destek / Diğer), adet, açıklama. En fazla 3 açık ilan. Formun üstünde: "Adres, telefon gibi kişisel bilgilerini yazma; ilanında yalnızca adın, sınıfın ve şehrin görünür."
- [İlanı kapat] → `POST /api/donations/needs/{id}/close`.
- `donationUpdated` → toast "İhtiyacın için {n} adet bağış sözü verildi" + kartı güncelle.

**Bağışçı: İhtiyaçlar (`/donor`)**
- `GET /api/donations/needs` (filtre: kategori, kademe, şehir). Kartta başlık, açıklama, kategori, "Elif · 7. sınıf · Van", ilerleme çubuğu, kalan adet (`quantity - pledgedQuantity`), [Destek ol].
- [Destek ol] → adet (1..kalan) + not → `POST /api/donations/needs/{id}/pledges` → "Teşekkürler! Taahhüdün kaydedildi."
- Bağışçının kendi taahhüdü kartın `pledges`'inde görünür ("Bu ilana 2 adet söz verdiniz").
- Ana sayfanın üstünde küçük özet: kaç taahhüt, kaçı teslim edildi (`GET /api/donations/pledges/mine`'dan hesaplayın).

**Bağışçı: Taahhütlerim (`/donor/pledges`)**
- `GET /api/donations/pledges/mine`. Durum: Söz verildi / Teslim edildi / İptal. `Pledged` olanlarda [İptal et] → `POST /api/donations/pledges/{id}/cancel`.

### 7.10 Profil sayfaları
- **Öğrenci:** `GET/PUT /api/students/me`. Kademe, sınıf, şehir, ilgi alanları, altyazı tercihi.
- **Gönüllü:** `GET/PUT /api/volunteers/me`. Bölüm, üniversite, meslek, bio, yetkinlikler, müsaitlik. Altında "Değerlendirmelerim" (`GET /api/volunteers/{myId}/ratings`) ve ortalama puan.

### 7.11 Admin paneli
**Başvurular (`/admin`):** sekmeler Pending / Approved / Rejected / Suspended (`GET /api/admin/volunteers?status=`). Detayda bölüm, üniversite, bio, yetkinlikler, müsaitlik; not alanı + duruma göre butonlar: Pending → [Onayla] [Reddet]; Approved → [Askıya al]; Rejected/Suspended → [Yeniden onayla]. İzin verilmeyen geçişte 409.

**Şikâyetler (`/admin/complaints`):**
- Sekmeler: Açık (`Open`), İnceleniyor (`UnderReview`), Kapananlar (`Resolved` + `Dismissed`), Tümü (`status` boş). `GET /api/admin/complaints?status=`.
- Satırda: tarih, şikâyet eden (ad, rol), şikâyet edilen (ad, rol, **hakkındaki şikâyet sayısı** — 2 ve üstü kırmızı rozet, yasaklıysa "Yasaklı" rozeti), neden etiketi, oturum başlığı.
- Detay paneli: açıklama, oturum türü/başlığı, iki kullanıcının e-postası. Butonlar:
  - `Open` → [İncelemeye al] (`/review`).
  - `Open`/`UnderReview` → [Haklı bul ve kapat] (işlem seçimi: Sadece kapat / Gönüllüyü askıya al — yalnızca şikâyet edilen gönüllüyse / Kullanıcıyı yasakla) + not → `/resolve`; [Yersiz bul] + not → `/dismiss`.
  - Şikâyet edilen yasaklıysa [Yasağı kaldır] → `POST /api/admin/users/{id}/unban`. Askıdaki gönüllüyü geri almak için Başvurular sekmesindeki [Yeniden onayla].
- "Yasakla" onay penceresi: "Bu kullanıcı hemen sistemden çıkarılacak ve giriş yapamayacak."

**İhtiyaçlar (`/admin/needs`):** `GET /api/donations/needs` + detayda tüm taahhütler; uygunsuz ilanda [İlanı kapat].

### 7.12 Şikâyet
- **Nereden açılır:** oturum odasında (karşı taraf için; `sessionId` ile), puanlama penceresinde ("Bir sorun mu yaşadınız? Şikâyet et"), birebir istek kartında (karşı taraf için, `sessionId` yoksa boş), bağışçının ilan kartında / öğrencinin taahhüt satırında.
- **Form (modal):** neden seçimi (aşağıdaki etiketlerle), açıklama (isteğe bağlı, 2000) → `POST /api/complaints` → "Şikâyetin alındı, ekibimiz inceleyecek."

  | `reason` | Etiket |
  |---|---|
  | `InappropriateLanguage` | Uygunsuz dil veya davranış |
  | `Harassment` | Taciz / rahatsız edici istek |
  | `PersonalInfo` | Kişisel bilgi veya iletişim bilgisi istedi |
  | `NoShow` | Oturuma gelmedi |
  | `Spam` | Reklam / alakasız içerik |
  | `Other` | Diğer |
- **Şikâyetlerim (`/complaints`):** `GET /api/complaints/mine`: kimi, ne zaman, neden, durum (Alındı / İnceleniyor / Sonuçlandı / Kapatıldı). Admin notu kullanıcıya gösterilmez.

### 7.13 Puanlama
- Oturum bitince (`sessionEnded` veya `Completed` durumu) puanlama penceresi: 5 yıldız + isteğe bağlı yorum → `POST /api/sessions/{sessionId}/ratings`.
  - Öğrenci eğitmeni puanlar (`rateeId` göndermez).
  - Eğitmen anlık soru ve randevuda öğrenciyi puanlar (`rateeId` gerekmez); açık derste isteğe bağlı, öğrenciyi seçer.
- Girişte/ana sayfada `GET /api/ratings/pending` boş değilse "Puanlamanızı bekleyen oturumlar" kartı.
- Gönüllü profilinde yorumlar: `GET /api/volunteers/{id}/ratings`.

---

## 8. Ortak bileşenler ve davranışlar

### 8.1 Bileşenler
| Bileşen | Kullanıldığı yer |
|---|---|
| `StatusBadge` (durum → renkli etiket) | soru, ders, istek, şikâyet, ilan, taahhüt |
| `Countdown` (bitiş zamanına geri sayım) | gelen çağrı (30 sn), randevu/ders başlangıcı |
| `StarRating` (okuma + seçme) | gönüllü kartı, puanlama |
| `DateTimePicker` (yerel saat seçer, UTC ISO gönderir) | ders aç, istek, karşı teklif |
| `AvailabilityTable` (haftalık müsaitlik) | gönüllü profili, istek formu |
| `ProgressBar` | ders kontenjanı, ihtiyaç ilerlemesi |
| `ComplaintDialog` | oda, puanlama, istek kartı, bağış |
| `Toast` + SignalR olay bildirimleri | tüm sayfalar |
| `EmptyState` | boş listeler ("Henüz isteğin yok — gönüllüleri incele") |
| `ActiveSessionBanner` | Student/Volunteer sayfalarının üstü |

### 8.2 Durum etiketleri
| Tip | Değer → Etiket |
|---|---|
| `QuestionStatus` | Analyzing/Matching: Analiz ediliyor · Offered: Eğitmen aranıyor · InSession: Görüşmede · Completed: Tamamlandı · NoVolunteer: Uygun eğitmen yok · Cancelled: İptal edildi |
| `SessionStatus` | Scheduled: Planlandı · Live: Canlı · Completed: Bitti · Cancelled: İptal edildi |
| `PrivateRequestStatus` | AwaitingVolunteer: Gönüllünün yanıtı bekleniyor · AwaitingStudent: Öğrencinin yanıtı bekleniyor · Accepted: Randevu oluştu · Rejected: Reddedildi · Cancelled: İptal edildi · Expired: Süresi doldu |
| `ComplaintStatus` | Open: Alındı · UnderReview: İnceleniyor · Resolved: Sonuçlandı · Dismissed: Kapatıldı |
| `NeedCategory` | Book: Kitap · Stationery: Kırtasiye · Device: Cihaz · Financial: Maddi destek · Other: Diğer |
| `DonationNeedStatus` | Open: Destek bekliyor · PartiallyMet: Kısmen karşılandı · Met: Karşılandı · Closed: Kapatıldı |
| `PledgeStatus` | Pledged: Söz verildi · Delivered: Teslim edildi · Cancelled: İptal edildi |
| `PresenceStatus` | Available: Müsait · Busy: Oturumda · Offline: Çevrimdışı |
| `EducationLevel` | Ilkokul: İlkokul · Ortaokul: Ortaokul · Lise: Lise |

### 8.3 Erişilebilirlik (projenin teması gereği önemli)
- Altyazı şeridi: en az 20 px yazı, koyu zemin üzerine açık renk, ekran okuyucu için `aria-live="polite"`.
- Tüm butonlarda görünür odak çerçevesi, ikon-butonlarda `aria-label`.
- Renk tek başına bilgi taşımasın (durum etiketlerinde metin de olsun).
- Mobil uyumlu (öğrencilerin çoğu telefondan bağlanır): oda ekranında görüntü üstte, tahta altta, altyazı sabit altta.

---

## 9. Mevcut frontend kodunda yapılacaklar

`frontend/src` içinde şu an olanlar ve backend'e bağlanması gerekenler:

| Dosya / yer | Durum | Yapılacak |
|---|---|---|
| `api/types.ts`, `api/endpoints.ts` | Eski tipler | [§3](#3-tipler-typescript) ve [§4](#4-endpointler)'teki tüm tip ve endpoint'leri ekleyin (özel istek, şikâyet, bağış, admin şikâyet, aktif oturum, puanlama, ders) |
| `lib/activeSession.ts` | `TODO(backend)`: aktif oturum tarayıcıda tutuluyor | Kaldırın; `GET /api/sessions/active` kullanın |
| `App.tsx` → `/session/:questionId` | Yalnızca anlık soru | `/session/:sessionId` yapın; türü `GET /api/sessions/active`'ten alın ([7.7](#77-oturum-odası)) |
| `pages/session/SessionRoom.tsx` | Tahta ve altyazı `TODO(backend)` | SignalR odasına bağlayın: `JoinSession`, `DrawWhiteboard`, `whiteboardOp`, `SendCaption`, `captionReceived`, `paceWarning`, `SetDrawPermission`, `sessionEnded` ([§5.2](#52-oturum-odası-aynı-bağlantı)) |
| `pages/student/AskPage.tsx` | Puanlama `TODO(backend)`; yalnızca metin | Tek sayfa akış: metin + fotoğraf, [Gönüllü eğitmen bul] / [Yapay zekaya çözdür], NoVolunteer'da yapay zeka önerisi, çözüm kartı ([7.3](#73-öğrenci-ana-sayfa-ve-soru-sor)); bitişte puanlama ([7.13](#713-puanlama)) |
| "Fotoğrafla çöz" sayfası ve menü öğesi | kaldırıldı | `/student/solve` artık `/student`e yönlenir; içerik soru sor sayfasında |
| `pages/student/VolunteersPage.tsx` | Birebir talep `TODO(backend)` | [Birebir ders iste] / [Mentorluk görüşmesi iste] formu ([7.6](#76-birebir-özel-ders--mentorluk-randevusu)) |
| `pages/donor/DonorHome.tsx` | Bağış `TODO(backend)` | `GET /api/donations/needs` + taahhüt ([7.9](#79-bağış)) |
| `realtime/RealtimeContext.tsx` | Eski olaylar | `privateRequestUpdated`, `donationUpdated`, `lessonStarted`, `lessonCancelled`, `sessionEnded` ekleyin |
| `components/Layout.tsx` | Kısıtlı menü | [§6](#6-sayfa-haritası)'daki menüler |
| Yeni sayfalar | yok | Öğrenci: Dersler, İsteklerim, Kariyer mentoru, İhtiyaçlarım · Gönüllü: Derslerim, İstekler · Bağışçı: Taahhütlerim · Admin: Şikâyetler, İhtiyaçlar · Ortak: Şikâyetlerim |

**Önerilen sıra** (demo için en değerli olandan): 1) oturum odası (tahta + altyazı) ve aktif oturum → 2) puanlama → 3) açık dersler → 4) birebir istek/randevu → 5) kariyer mentoru → 6) bağış → 7) şikâyet + admin şikâyet paneli.

---

## 10. Backend'de olmayanlar

Bunlar için endpoint **yok**; uydurmayın. Gerekirse arayüzde gizleyin veya "Yakında" deyin.

| Yok | Not |
|---|---|
| Şifre sıfırlama / e-posta doğrulama / şifre değiştirme | Demo hesaplarla çalışın |
| Token yenileme (refresh) | 4 saat sonra yeniden giriş |
| Profil fotoğrafı, genel dosya/görsel yükleme | Yalnızca soru fotoğrafı var: `POST /api/questions/photo` (soruyla saklanır, yalnızca öğrenci, çağrı alan eğitmen ve admin görür) ve `POST /api/solver/photo` (yapay zeka çözümü, saklanmaz) |
| Kullanıcılar arası mesajlaşma / sohbet | İletişim: istek mesajı, öneri notları ve oturum odası |
| Öğrencinin geçmiş soruları listesi | Yalnızca `GET /api/questions/current` |
| Bildirim geçmişi / okunmamış bildirim listesi | Bildirimler yalnızca anlık (SignalR); listeleri REST'ten çekin |
| Admin: tüm kullanıcılar listesi, istatistik/dashboard endpoint'i | Admin şikâyet ve başvuru listeleri var; sayıları bu listelerin `totalCount`'undan alın |
| Ödeme, para transferi, adres/telefon paylaşımı | Bağış yalnızca taahhüt kaydıdır |
| Gönüllünün takvime tek tek "boş slot" açması | Haftalık müsaitlik + istek/karşı teklif ile randevu |
| Hesap silme | — |

---

## 11. Demo hesaplar ve demo senaryosu

Şifreler `backend/src/EsitEgitim.Api/appsettings.Development.json` → `Seed` bölümünde (yalnızca yerel geliştirme).

| E-posta | Rol | Durum |
|---|---|---|
| admin@demo.local | Admin | |
| ayse.gonullu@demo.local | Volunteer | Onaylı, müsait · Ortaokul/Lise Matematik · ★4.7 (3 yorum) |
| mehmet.gonullu@demo.local | Volunteer | Onaylı, müsait · Lise Fizik, Ortaokul Fen · ★4.5 |
| selin.gonullu@demo.local | Volunteer | Onaylı, müsait · İlkokul Matematik/Türkçe, Ortaokul Türkçe |
| zeynep.mentor@demo.local | Volunteer | Onaylı · Bilgisayar Müh. mentorluğu, Lise Matematik · Emre'den bekleyen mentorluk isteği var |
| burak.mentor@demo.local | Volunteer | Onaylı, müsait · Tıp mentorluğu, Lise Biyoloji |
| can.bekleyen@demo.local | Volunteer | Onay bekliyor |
| elif.ogrenci@demo.local | Student | 7. sınıf, Van, **altyazı istiyor** · 1 ihtiyaç ilanı |
| emre.ogrenci@demo.local | Student | 12. sınıf, Şanlıurfa · ilgi: bilgisayar · 1 ilan (kısmen karşılanmış) |
| mert.ogrenci@demo.local | Student | 4. sınıf, Hakkari · 2 ilan |
| bagisci@demo.local | Donor | 1 taahhüt |

Demo verisi ayrıca: geçmiş oturumlar ve yorumlar, önümüzdeki 3 güne yayılmış 3 açık ders, 4 ihtiyaç ilanı, 1 bekleyen mentorluk isteği.

**Demo senaryosu (jüri, ~5 dk):**
1. **Anlık soru + yapay zeka:** `ayse.gonullu` ile girip müsait ol. Başka tarayıcıda `elif.ogrenci` ile "Bir işi 3 işçi 12 günde bitiriyorsa 4 işçi kaç günde bitirir?" sor → konu "Oran ve Orantı" bulunur, çağrı Ayşe'ye düşer → kabul.
2. **Erişilebilir oda:** Elif altyazı istediği için altyazı açık; Ayşe tahtaya formül yazar, konuşur, altyazı akar; hızlı konuşunca "yavaşlayın" uyarısı → oturumu bitir → iki taraf puanlar.
3. **Kariyer mentoru:** `emre.ogrenci` "Bilgisayarı seviyorum, hangi bölümü seçmeliyim?" → yapay zeka cevabı + Zeynep önerisi → [Mentorluk görüşmesi iste].
4. **Randevu pazarlığı:** `zeynep.mentor` bekleyen isteğe karşı teklif verir → Emre kabul eder → randevu oluşur.
5. **Bağış:** `bagisci` Mert'in tablet ilanına destek olur → Mert'e anlık bildirim.
6. **Güvenlik:** Elif oturumdan şikâyet açar → `admin` şikâyeti görür, inceler, sonuçlandırır.

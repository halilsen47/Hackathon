// Kaynak: docs/frontend-guide.md §3. Alan adları ve enum değerleri backend ile birebir aynıdır.
// Belge ile Swagger çelişirse Swagger doğrudur:
//   npx openapi-typescript http://localhost:5031/swagger/v1/swagger.json -o src/api/schema.d.ts

// ---------- Enum'lar
export type EducationLevel = "Ilkokul" | "Ortaokul" | "Lise";
export type Role = "Student" | "Volunteer" | "Donor" | "Admin";
export type VolunteerApprovalStatus = "Pending" | "Approved" | "Rejected" | "Suspended";
export type PresenceStatus = "Offline" | "Available" | "Busy"; // Busy'yi sistem verir
export type ExpertiseKind = "Curriculum" | "Mentorship";
export type DayOfWeek =
  | "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
export type QuestionStatus =
  | "Created" | "Analyzing" | "Matching" | "Offered" | "InSession"
  | "Completed" | "NoVolunteer" | "Cancelled";
export type SessionStatus = "Scheduled" | "Live" | "Completed" | "Cancelled";

// ---------- Ortak
export interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number }

// ---------- Kimlik
export interface CurrentUser {
  id: string; fullName: string; email: string; roles: Role[];
  volunteerStatus: VolunteerApprovalStatus | null;
}
export interface AuthResponse { accessToken: string; expiresAt: string; user: CurrentUser }

export interface LoginRequest { email: string; password: string }
export interface RegisterStudentRequest {
  fullName: string; email: string; password: string;
  level: EducationLevel; grade: number;
  city?: string; interests?: string; needsCaptions: boolean;
}
export interface RegisterDonorRequest { fullName: string; email: string; password: string }
export interface RegisterVolunteerRequest {
  fullName: string; email: string; password: string;
  university?: string; department: string; occupation?: string; bio?: string;
  expertises: ExpertiseInput[];
  availability: AvailabilityInput[];
}
export interface ExpertiseInput {
  kind: ExpertiseKind;
  level?: EducationLevel;
  subject?: string;
  topicCode?: string;
  mentorshipField?: string;
}
export interface AvailabilityInput { dayOfWeek: DayOfWeek; startTime: string; endTime: string }

// ---------- Müfredat
export interface CurriculumTopic {
  code: string; level: EducationLevel; grade: number; subject: string; unit: string; topic: string;
}

// ---------- Profiller
export interface StudentProfile {
  userId: string; fullName: string; email: string;
  level: EducationLevel; grade: number; city: string | null; interests: string | null; needsCaptions: boolean;
}
export interface UpdateStudentProfileRequest {
  level: EducationLevel; grade: number; city?: string; interests?: string; needsCaptions: boolean;
}
export interface Expertise {
  id: string; kind: ExpertiseKind; level: EducationLevel | null; subject: string | null;
  topicCode: string | null; topicName: string | null; mentorshipField: string | null;
}
export interface Availability { dayOfWeek: DayOfWeek; startTime: string; endTime: string }
export interface VolunteerProfile {
  userId: string; fullName: string; email: string; registeredAt: string;
  university: string | null; department: string; occupation: string | null; bio: string | null;
  approvalStatus: VolunteerApprovalStatus; reviewedAt: string | null; reviewNote: string | null;
  presence: PresenceStatus; ratingAverage: number; ratingCount: number;
  expertises: Expertise[]; availability: Availability[];
}
export interface VolunteerPublic {
  userId: string; fullName: string; university: string | null; department: string;
  occupation: string | null; bio: string | null; presence: PresenceStatus;
  ratingAverage: number; ratingCount: number; expertises: Expertise[]; availability: Availability[];
}
export type UpdateVolunteerProfileRequest =
  Omit<RegisterVolunteerRequest, "fullName" | "email" | "password">;

// ---------- Anlık soru
export interface SessionInfo {
  id: string; title: string; meetingUrl: string | null;
  volunteerId: string; volunteerName: string; studentId: string; studentName: string;
  captionsEnabled: boolean; startsAt: string; status: SessionStatus;
}
export interface Question {
  id: string; text: string; status: QuestionStatus;
  topicCode: string | null; topicName: string | null; subject: string | null;
  difficulty: number | null;
  analysisConfidence: number | null;
  attemptCount: number;
  createdAt: string; closedAt: string | null;
  session: SessionInfo | null;
  hasImage: boolean;                   // fotoğraflı soru: questionApi.image(id)
}
export interface IncomingOffer {
  offerId: string; questionId: string; text: string;
  topicCode: string | null; topicName: string | null; subject: string | null;
  level: EducationLevel; grade: number; difficulty: number | null;
  studentFirstName: string; needsCaptions: boolean;
  expiresAt: string;
  hasImage: boolean;                   // fotoğraflı soru: questionApi.image(questionId)
}

// ---------- SignalR olayları (frontend-guide §5)
export interface OfferWithdrawnEvent { offerId: string; reason: "timeout" | "cancelled" }
export interface PresenceChangedEvent { presence: PresenceStatus }

// ---------- Canlı oturum (frontend-guide §3, §5.2)
export type SessionType = "Instant" | "Private" | "OpenLesson";

export interface ActiveSession {
  sessionId: string; type: SessionType; title: string;
  meetingUrl: string | null; captionsEnabled: boolean; startsAt: string;
  isVolunteer: boolean;                // eğitmen olarak mı katılıyor
  questionId: string | null;           // anlık soru oturumunda dolu
}

export interface RoomMember { userId: string; name: string; role: "Volunteer" | "Student"; canDraw: boolean }
export interface Caption {
  sessionId: string; speakerId: string; speakerName: string; text: string; isFinal: boolean; at: string;
}
export interface RoomSnapshot {        // JoinSession dönüşü
  sessionId: string; title: string; role: "Volunteer" | "Student"; canDraw: boolean;
  captionsEnabled: boolean; members: RoomMember[];
  whiteboard: WhiteboardOp[];          // tahtanın şu anki hali (geç katılan için)
  captions: Caption[];
}
export interface PaceWarning {
  sessionId: string; reason: "tooFast" | "captionLag";
  wordsPerMinute: number; limit: number; latencyMs: number | null;
}

/**
 * Tahta işlemleri. Koordinatlar 0-1 arası (tahta genişliği/yüksekliğine oranla).
 * Frontend kuralı: width ve size, tahta genişliğinin 1/1000'i cinsindendir (ekran boyutundan bağımsız).
 * Aynı id ile tekrar gönderilen stroke/shape/text/formula öncekini günceller.
 */
export type ShapeKind = "line" | "arrow" | "rect" | "ellipse";
export type DrawableOp =
  | { type: "stroke"; id: string; points: number[]; color: string; width: number }
  | { type: "shape"; id: string; kind: ShapeKind; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { type: "text"; id: string; x: number; y: number; text: string; color: string; size: number }
  | { type: "formula"; id: string; x: number; y: number; latex: string; color: string; size: number };
export type WhiteboardOp =
  | DrawableOp
  | { type: "erase"; targetId: string }
  | { type: "clear" };

// ---------- Açık dersler (§3, §4.4). lesson.id aynı zamanda oda (oturum) Id'sidir.
export interface Lesson {
  id: string; title: string; description: string | null;
  topicCode: string | null; topicName: string | null; subject: string | null;
  level: EducationLevel | null; grade: number | null;
  volunteerId: string; volunteerName: string; volunteerRating: number;
  startsAt: string; endsAt: string; capacity: number; enrolledCount: number;
  status: SessionStatus;
  captionsEnabled: boolean;
  isEnrolled: boolean;
  meetingUrl: string | null;
}
export interface CreateLessonRequest {
  title: string; description?: string; topicCode: string;
  startsAt: string;            // UTC
  durationMinutes: number;     // 15-180
  capacity: number;            // 2-100
}
export interface LessonEvent { lessonId: string; title: string; startsAt: string; meetingUrl: string | null }

// ---------- Birebir özel ders / mentorluk randevusu (§4.5, §7.6)
export type PrivateRequestStatus = "AwaitingVolunteer" | "AwaitingStudent" | "Accepted" | "Rejected" | "Cancelled" | "Expired";
export type ProposalParty = "Student" | "Volunteer";
export interface CreatePrivateRequest {
  volunteerId: string; kind: ExpertiseKind; topicCode?: string | null;
  message: string;             // 10-2000
  startsAt: string;            // UTC; en az 30 dk, en fazla 30 gün sonrası
  durationMinutes: number;     // 15-120
  note?: string;
}
export interface ProposeTimeRequest { startsAt: string; durationMinutes: number; note?: string }
export interface Proposal {
  id: string; proposedBy: ProposalParty; startsAt: string; endsAt: string;
  note: string | null; withinAvailability: boolean; createdAt: string;
}
export interface PrivateSession {
  sessionId: string; status: SessionStatus; startsAt: string; endsAt: string; captionsEnabled: boolean;
  meetingUrl: string | null;
}
export interface PrivateRequest {
  id: string; status: PrivateRequestStatus; kind: ExpertiseKind;
  topicCode: string | null; topicName: string | null; subject: string | null; message: string;
  studentId: string; studentName: string; studentLevel: EducationLevel | null; studentGrade: number | null;
  volunteerId: string; volunteerName: string; volunteerDepartment: string;
  isMyTurn: boolean;
  currentProposal: Proposal;
  proposals: Proposal[];
  session: PrivateSession | null;
  createdAt: string; updatedAt: string;
}

// ---------- Puanlama (§4.6, §7.13)
export interface CreateRatingRequest { score: number; comment?: string; rateeId?: string }
export interface Rating { id: string; sessionId: string; raterId: string; rateeId: string; score: number; comment: string | null; createdAt: string }
export interface PendingRating {
  sessionId: string; sessionType: SessionType; title: string; endedAt: string; rateeId: string; rateeName: string;
}
export interface VolunteerReview { score: number; comment: string | null; raterFirstName: string; sessionType: SessionType; createdAt: string }

// ---------- Kariyer mentoru (§4.7, §7.8)
export interface MentorChatMessage { role: "user" | "assistant"; content: string }
export interface MentorChatRequest { messages: MentorChatMessage[] }
export interface MentorSuggestion {
  volunteerId: string; fullName: string; department: string; university: string | null;
  field: string; ratingAverage: number; ratingCount: number; presence: PresenceStatus;
}
export interface MentorChatReply {
  reply: string; suggestedFields: string[]; suggestedMentors: MentorSuggestion[];
  source: "llm" | "fallback" | "backend";
}

// ---------- Şikâyet (§4.8, §7.12)
export type ComplaintStatus = "Open" | "UnderReview" | "Resolved" | "Dismissed";
export type ComplaintReason = "InappropriateLanguage" | "Harassment" | "PersonalInfo" | "NoShow" | "Spam" | "Other";
export type ComplaintAction = "None" | "SuspendVolunteer" | "BanUser";
export interface CreateComplaintRequest {
  reportedUserId: string; sessionId?: string | null; reason: ComplaintReason; description?: string;
}
export interface MyComplaint {
  id: string; reportedUserName: string; sessionId: string | null; reason: ComplaintReason;
  description: string | null; status: ComplaintStatus; createdAt: string; resolvedAt: string | null;
}
export interface ComplaintUser {
  id: string; fullName: string; email: string; roles: Role[]; isBanned: boolean;
  complaintCount: number; volunteerStatus: VolunteerApprovalStatus | null;
}
export interface AdminComplaint {
  id: string; reporter: ComplaintUser; reported: ComplaintUser;
  sessionId: string | null; sessionTitle: string | null; sessionType: SessionType | null;
  reason: ComplaintReason; description: string | null; status: ComplaintStatus;
  adminNote: string | null; createdAt: string; resolvedAt: string | null;
}
export interface ResolveComplaintRequest { action: ComplaintAction; note?: string }

// ---------- Bağış (§4.9, §7.9). Adres/telefon/para platformdan geçmez.
export type NeedCategory = "Book" | "Stationery" | "Device" | "Financial" | "Other";
export type DonationNeedStatus = "Open" | "PartiallyMet" | "Met" | "Closed";
export type PledgeStatus = "Pledged" | "Delivered" | "Cancelled";
export interface CreateNeedRequest { title: string; description?: string; category: NeedCategory; quantity: number }
export interface CreatePledgeRequest { quantity: number; note?: string }
export interface Pledge {
  id: string; needId: string; needTitle: string; donorFirstName: string;
  quantity: number; note: string | null; status: PledgeStatus; createdAt: string;
}
export interface Need {
  id: string; title: string; description: string | null; category: NeedCategory;
  quantity: number; pledgedQuantity: number; deliveredQuantity: number;
  status: DonationNeedStatus;
  studentFirstName: string; studentLevel: EducationLevel | null; studentGrade: number | null; city: string | null;
  createdAt: string; isMine: boolean; pledges: Pledge[];
}

// ---------- Fotoğrafla soru çöz (yapay zeka ekibi, Halil'in backend uçları yazılıyor)
export interface SolveResultDto {
  recognizedText: string;   // fotoğraftan okunan soru
  subject: string | null;
  answer: string;           // kısa sonuç
  explanation: string;      // Markdown + $formül$
  confident: boolean;
  source: "gemini" | "llm" | "fallback" | "backend";
}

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
}
export interface IncomingOffer {
  offerId: string; questionId: string; text: string;
  topicCode: string | null; topicName: string | null; subject: string | null;
  level: EducationLevel; grade: number; difficulty: number | null;
  studentFirstName: string; needsCaptions: boolean;
  expiresAt: string;
}

// ---------- SignalR olayları (frontend-guide §5)
export interface OfferWithdrawnEvent { offerId: string; reason: "timeout" | "cancelled" }
export interface PresenceChangedEvent { presence: PresenceStatus }

// ---------- Canlı oturum (frontend-guide §3 "Canlı oturum odası", §5)
export type SessionType = "Instant" | "Private" | "OpenLesson";

export interface ActiveSession {
  sessionId: string; type: SessionType; title: string;
  meetingUrl: string | null; captionsEnabled: boolean; startsAt: string;
  isVolunteer: boolean;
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

export interface LessonEvent { lessonId: string; title: string; startsAt: string; meetingUrl: string | null }

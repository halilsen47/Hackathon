// frontend-guide §4'teki endpoint'lerin tamamı. Burada olmayan bir endpoint'i uydurmayın:
// backend'de yoksa ekranı mock veriyle yapın ve `TODO(backend)` ile işaretleyin.
import { API_URL, ApiError, api, tokenStore } from "./http";
import type {
  ActiveSession, AdminComplaint, ComplaintReason, ComplaintStatus, CreateComplaintRequest, CreateLessonRequest,
  CreateNeedRequest, CreatePledgeRequest, CreatePrivateRequest, CreateRatingRequest, Lesson, MentorChatReply,
  MentorChatRequest, MyComplaint, Need, NeedCategory, PendingRating, Pledge, PrivateRequest, ProposeTimeRequest,
  Rating, ResolveComplaintRequest, ComplaintUser, SolveResultDto, VolunteerReview, AuthResponse, CurrentUser, CurriculumTopic, EducationLevel, IncomingOffer, LoginRequest,
  PagedResult, Question, RegisterDonorRequest, RegisterStudentRequest, RegisterVolunteerRequest,
  StudentProfile, UpdateStudentProfileRequest, UpdateVolunteerProfileRequest,
  VolunteerApprovalStatus, VolunteerProfile, VolunteerPublic,
} from "./types";

export const authApi = {
  login: (body: LoginRequest) =>
    api<AuthResponse>("/api/auth/login", { method: "POST", body, skipAuthRedirect: true }),
  registerStudent: (body: RegisterStudentRequest) =>
    api<AuthResponse>("/api/auth/register/student", { method: "POST", body }),
  registerVolunteer: (body: RegisterVolunteerRequest) =>
    api<AuthResponse>("/api/auth/register/volunteer", { method: "POST", body }),
  registerDonor: (body: RegisterDonorRequest) =>
    api<AuthResponse>("/api/auth/register/donor", { method: "POST", body }),
  me: () => api<CurrentUser>("/api/auth/me"),
};

export const curriculumApi = {
  topics: (q: { level?: EducationLevel; grade?: number; subject?: string } = {}) =>
    api<CurriculumTopic[]>("/api/curriculum", { query: q }),
  subjects: (level?: EducationLevel) =>
    api<string[]>("/api/curriculum/subjects", { query: { level } }),
};

export const studentApi = {
  me: () => api<StudentProfile>("/api/students/me"),
  update: (body: UpdateStudentProfileRequest) =>
    api<StudentProfile>("/api/students/me", { method: "PUT", body }),
};

export interface VolunteerSearch {
  level?: EducationLevel; subject?: string; mentorshipField?: string;
  onlyAvailable?: boolean; page?: number; pageSize?: number;
}

export const volunteerApi = {
  search: (q: VolunteerSearch = {}) =>
    api<PagedResult<VolunteerPublic>>("/api/volunteers", { query: { ...q } }),
  get: (id: string) => api<VolunteerPublic>(`/api/volunteers/${id}`),
  me: () => api<VolunteerProfile>("/api/volunteers/me"),
  update: (body: UpdateVolunteerProfileRequest) =>
    api<VolunteerProfile>("/api/volunteers/me", { method: "PUT", body }),
  /** Busy'yi sistem verir; kullanıcı yalnızca Available/Offline seçebilir. */
  setPresence: (presence: "Available" | "Offline") =>
    api<{ presence: "Available" | "Offline" }>("/api/volunteers/me/presence", { method: "PUT", body: { presence } }),
  /** 204 → çağrı yok (undefined döner). */
  currentOffer: () => api<IncomingOffer | undefined>("/api/volunteers/me/offer"),
  reviews: (id: string, page = 1, pageSize = 10) =>
    api<PagedResult<VolunteerReview>>(`/api/volunteers/${id}/ratings`, { query: { page, pageSize } }),
};

export const questionApi = {
  /** subject: isteğe bağlı ders ipucu (yapay zeka çözümünün subject'i); konu bulunamazsa eşleştirme bu derse göre yapılır. */
  ask: (text: string, subject?: string | null) =>
    api<Question>("/api/questions", { method: "POST", body: subject ? { text, subject } : { text } }),
  /** Fotoğraflı soru: metin isteğe bağlı (≤2000). Metin kısaysa backend konu için fotoğrafı yapay zekaya okutur. */
  askWithPhoto: (image: Blob, text?: string, subject?: string | null) => {
    const form = new FormData();
    form.append("image", image, "soru.jpg");
    if (text) form.append("text", text);
    if (subject) form.append("subject", subject);
    return api<Question>("/api/questions/photo", { method: "POST", body: form });
  },
  /** Soru fotoğrafı (sahibi öğrenci, çağrı alan eğitmen, admin). <img src> token gönderemediği için blob olarak alınır. */
  image: async (id: string): Promise<Blob> => {
    const auth = tokenStore.get();
    const res = await fetch(new URL(`/api/questions/${id}/image`, API_URL), {
      headers: auth ? { Authorization: `Bearer ${auth.accessToken}` } : {},
    });
    if (!res.ok) throw new ApiError(res.status, "Fotoğraf yüklenemedi.");
    return res.blob();
  },
  /** 204 → açık soru yok (undefined döner). */
  current: () => api<Question | undefined>("/api/questions/current"),
  get: (id: string) => api<Question>(`/api/questions/${id}`),
  cancel: (id: string) => api<Question>(`/api/questions/${id}/cancel`, { method: "POST" }),
  complete: (id: string) => api<Question>(`/api/questions/${id}/complete`, { method: "POST" }),
};

export const offerApi = {
  accept: (offerId: string) => api<Question>(`/api/offers/${offerId}/accept`, { method: "POST" }),
  reject: (offerId: string) => api<void>(`/api/offers/${offerId}/reject`, { method: "POST" }),
};

export const adminApi = {
  volunteers: (q: { status?: VolunteerApprovalStatus; page?: number; pageSize?: number } = {}) =>
    api<PagedResult<VolunteerProfile>>("/api/admin/volunteers", { query: q }),
  volunteer: (id: string) => api<VolunteerProfile>(`/api/admin/volunteers/${id}`),
  approve: (id: string, note?: string) =>
    api<VolunteerProfile>(`/api/admin/volunteers/${id}/approve`, { method: "POST", body: { note } }),
  reject: (id: string, note?: string) =>
    api<VolunteerProfile>(`/api/admin/volunteers/${id}/reject`, { method: "POST", body: { note } }),
  suspend: (id: string, note?: string) =>
    api<VolunteerProfile>(`/api/admin/volunteers/${id}/suspend`, { method: "POST", body: { note } }),
};

export const sessionsApi = {
  /** Kullanıcının şu an canlı oturumu; yoksa 204 (undefined). Sayfa yenilenince odaya dönmek için. */
  active: () => api<ActiveSession | undefined>("/api/sessions/active"),
};

export const ratingsApi = {
  rate: (sessionId: string, body: CreateRatingRequest) =>
    api<Rating>(`/api/sessions/${sessionId}/ratings`, { method: "POST", body }),
  pending: () => api<PendingRating[]>("/api/ratings/pending"),
};

export interface LessonSearch {
  level?: EducationLevel; subject?: string; topicCode?: string; onlyAvailable?: boolean; page?: number; pageSize?: number;
}
export const lessonsApi = {
  search: (q: LessonSearch = {}) => api<PagedResult<Lesson>>("/api/lessons", { query: { ...q } }),
  mine: () => api<Lesson[]>("/api/lessons/mine"),
  get: (id: string) => api<Lesson>(`/api/lessons/${id}`),
  create: (body: CreateLessonRequest) => api<Lesson>("/api/lessons", { method: "POST", body }),
  enroll: (id: string) => api<Lesson>(`/api/lessons/${id}/enroll`, { method: "POST" }),
  unenroll: (id: string) => api<Lesson>(`/api/lessons/${id}/enroll`, { method: "DELETE" }),
  start: (id: string) => api<Lesson>(`/api/lessons/${id}/start`, { method: "POST" }),
  complete: (id: string) => api<Lesson>(`/api/lessons/${id}/complete`, { method: "POST" }),
  cancel: (id: string) => api<Lesson>(`/api/lessons/${id}/cancel`, { method: "POST" }),
};

export const privateRequestsApi = {
  create: (body: CreatePrivateRequest) => api<PrivateRequest>("/api/private-requests", { method: "POST", body }),
  /** active=true: bekleyenler + yaklaşan/canlı randevular. */
  mine: (active?: boolean) => api<PrivateRequest[]>("/api/private-requests/mine", { query: { active } }),
  get: (id: string) => api<PrivateRequest>(`/api/private-requests/${id}`),
  accept: (id: string) => api<PrivateRequest>(`/api/private-requests/${id}/accept`, { method: "POST" }),
  counter: (id: string, body: ProposeTimeRequest) =>
    api<PrivateRequest>(`/api/private-requests/${id}/counter`, { method: "POST", body }),
  reject: (id: string, note?: string) =>
    api<PrivateRequest>(`/api/private-requests/${id}/reject`, { method: "POST", body: { note } }),
  cancel: (id: string, note?: string) =>
    api<PrivateRequest>(`/api/private-requests/${id}/cancel`, { method: "POST", body: { note } }),
  start: (id: string) => api<PrivateRequest>(`/api/private-requests/${id}/start`, { method: "POST" }),
  complete: (id: string) => api<PrivateRequest>(`/api/private-requests/${id}/complete`, { method: "POST" }),
};

export const mentorApi = {
  chat: (body: MentorChatRequest) => api<MentorChatReply>("/api/mentor/chat", { method: "POST", body }),
};

export const complaintsApi = {
  reasons: () => api<ComplaintReason[]>("/api/complaints/reasons"),
  create: (body: CreateComplaintRequest) => api<MyComplaint>("/api/complaints", { method: "POST", body }),
  mine: () => api<MyComplaint[]>("/api/complaints/mine"),
};

export const adminComplaintsApi = {
  list: (q: { status?: ComplaintStatus; page?: number; pageSize?: number } = {}) =>
    api<PagedResult<AdminComplaint>>("/api/admin/complaints", { query: q }),
  get: (id: string) => api<AdminComplaint>(`/api/admin/complaints/${id}`),
  review: (id: string) => api<AdminComplaint>(`/api/admin/complaints/${id}/review`, { method: "POST" }),
  resolve: (id: string, body: ResolveComplaintRequest) =>
    api<AdminComplaint>(`/api/admin/complaints/${id}/resolve`, { method: "POST", body }),
  dismiss: (id: string, note?: string) =>
    api<AdminComplaint>(`/api/admin/complaints/${id}/dismiss`, { method: "POST", body: { note } }),
  unban: (userId: string) => api<ComplaintUser>(`/api/admin/users/${userId}/unban`, { method: "POST" }),
};

export const donationsApi = {
  needs: (q: { category?: NeedCategory; level?: EducationLevel; city?: string; page?: number; pageSize?: number } = {}) =>
    api<PagedResult<Need>>("/api/donations/needs", { query: q }),
  need: (id: string) => api<Need>(`/api/donations/needs/${id}`),
  createNeed: (body: CreateNeedRequest) => api<Need>("/api/donations/needs", { method: "POST", body }),
  myNeeds: () => api<Need[]>("/api/donations/needs/mine"),
  closeNeed: (id: string) => api<Need>(`/api/donations/needs/${id}/close`, { method: "POST" }),
  pledge: (needId: string, body: CreatePledgeRequest) =>
    api<Pledge>(`/api/donations/needs/${needId}/pledges`, { method: "POST", body }),
  myPledges: () => api<Pledge[]>("/api/donations/pledges/mine"),
  cancelPledge: (id: string) => api<Pledge>(`/api/donations/pledges/${id}/cancel`, { method: "POST" }),
  delivered: (id: string) => api<Pledge>(`/api/donations/pledges/${id}/delivered`, { method: "POST" }),
};

export type SolveResult = SolveResultDto;

export const solverApi = {
  /** Fotoğraftan çözüm: multipart/form-data (image: jpeg/png/webp, ≤5 MB; note = öğrencinin yazdığı metin, ≤2000). */
  photo: (image: Blob, note?: string) => {
    const form = new FormData();
    form.append("image", image, "soru.jpg");
    if (note) form.append("note", note);
    return api<SolveResultDto>("/api/solver/photo", { method: "POST", body: form });
  },
  /** Yazılı soruyu (ya da okunan metnin düzeltilmiş halini) çözdürür. */
  text: (text: string) => api<SolveResultDto>("/api/solver/text", { method: "POST", body: { text } }),
};

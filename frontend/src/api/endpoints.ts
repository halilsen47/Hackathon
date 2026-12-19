// frontend-guide §4'teki endpoint'lerin tamamı. Burada olmayan bir endpoint'i uydurmayın:
// backend'de yoksa ekranı mock veriyle yapın ve `TODO(backend)` ile işaretleyin.
import { api } from "./http";
import type {
  ActiveSession, AuthResponse, CurrentUser, CurriculumTopic, EducationLevel, IncomingOffer, LoginRequest,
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
};

export const questionApi = {
  ask: (text: string) => api<Question>("/api/questions", { method: "POST", body: { text } }),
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

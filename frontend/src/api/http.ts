// Backend ile konuşan tek yer. Token ekleme, hata biçimi (ProblemDetails) ve 401 yönlendirmesi burada.

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:5031";

const TOKEN_KEY = "esit.auth";

interface StoredAuth { accessToken: string; expiresAt: string }

export const tokenStore = {
  get(): StoredAuth | null {
    try {
      const raw = localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as StoredAuth;
      if (parseUtc(v.expiresAt).getTime() <= Date.now()) {
        localStorage.removeItem(TOKEN_KEY);
        return null;
      }
      return v;
    } catch {
      return null;
    }
  },
  set(v: StoredAuth) {
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify(v)); } catch { /* gizli mod vb. */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* yok say */ }
  },
};

/** Backend tüm zamanları UTC verir; sonunda Z olmasa bile UTC kabul edilir (frontend-guide §2). */
export function parseUtc(value: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : value + "Z");
}

/** ProblemDetails biçimindeki backend hatası. */
export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail?: string;
  readonly errors: Record<string, string[]>;
  readonly retryAfter?: number;

  constructor(status: number, title: string, opts: { detail?: string; errors?: Record<string, string[]>; retryAfter?: number } = {}) {
    super(title);
    this.status = status;
    this.title = title;
    this.detail = opts.detail;
    this.errors = opts.errors ?? {};
    this.retryAfter = opts.retryAfter;
  }

  /** Form alanına ait doğrulama mesajı. Anahtarlar büyük/küçük harf duyarsız eşleşir ("Grade" ↔ "grade"). */
  field(name: string): string | undefined {
    const key = Object.keys(this.errors).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? this.errors[key].join(" ") : undefined;
  }

  /** "Expertises[0]", "Expertises[0].Subject" gibi bir listeye ait tüm mesajlar. */
  fieldsStartingWith(prefix: string): string[] {
    const p = prefix.toLowerCase();
    return Object.entries(this.errors)
      .filter(([k]) => k.toLowerCase().startsWith(p))
      .flatMap(([, v]) => v);
  }
}

/** Kullanıcıya gösterilecek tek satırlık mesaj. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) {
      return err.retryAfter
        ? `Çok fazla istek gönderildi. ${err.retryAfter} saniye sonra tekrar deneyin.`
        : "Çok fazla istek gönderildi. Biraz bekleyip tekrar deneyin.";
    }
    if (err.status === 400 && Object.keys(err.errors).length) return "Lütfen işaretli alanları düzeltin.";
    return err.title;
  }
  return "Beklenmeyen bir hata oluştu.";
}

let unauthorizedHandler: (() => void) | null = null;
/** Token süresi dolunca (401) çağrılır; AuthProvider girişe yönlendirir. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  query?: Query;
  /** Giriş isteğinde 401 "hatalı şifre" demektir; oturumu kapatmaya gerek yok. */
  skipAuthRedirect?: boolean;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(path, API_URL);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }

  const isForm = opts.body instanceof FormData; // dosya yükleme: tarayıcı sınırı (boundary) kendisi ekler
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  const auth = tokenStore.get();
  if (auth) headers.Authorization = `Bearer ${auth.accessToken}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers,
      body: isForm ? (opts.body as FormData) : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Sunucuya ulaşılamadı. Backend çalışıyor mu? (http://localhost:5031)");
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data = text ? safeJson(text) : undefined;

  if (res.ok) return data as T;

  const problem = (data ?? {}) as { title?: string; detail?: string; errors?: Record<string, string[]> };
  const retry = Number(res.headers.get("Retry-After"));

  if (res.status === 401 && !opts.skipAuthRedirect) {
    tokenStore.clear();
    unauthorizedHandler?.();
  }

  throw new ApiError(res.status, problem.title ?? defaultTitle(res.status), {
    detail: problem.detail,
    errors: problem.errors,
    retryAfter: Number.isFinite(retry) && retry > 0 ? retry : undefined,
  });
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

function defaultTitle(status: number): string {
  switch (status) {
    case 401: return "Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.";
    case 403: return "Bu işlem için yetkiniz yok.";
    case 404: return "Kayıt bulunamadı.";
    case 409: return "İşlem şu an yapılamıyor; sayfayı yenileyin.";
    case 413: return "Dosya çok büyük.";
    case 423: return "Hesabınız geçici olarak kilitlendi.";
    case 429: return "Çok fazla istek gönderildi.";
    default: return "Sunucu hatası oluştu.";
  }
}

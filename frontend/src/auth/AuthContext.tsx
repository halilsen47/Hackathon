import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi } from "../api/endpoints";
import { setUnauthorizedHandler, tokenStore } from "../api/http";
import type { AuthResponse, CurrentUser, Role } from "../api/types";

interface AuthState {
  user: CurrentUser | null;
  token: string | null;
  /** Açılışta kayıtlı token doğrulanırken true. */
  loading: boolean;
  /** Giriş/kayıt uçlarından dönen cevabı oturuma çevirir. */
  signIn: (res: AuthResponse) => void;
  signOut: () => void;
  /** GET /api/auth/me ile güncel kullanıcıyı (ör. gönüllü onay durumu) yeniler. */
  refresh: () => Promise<CurrentUser | null>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [token, setToken] = useState<string | null>(() => tokenStore.get()?.accessToken ?? null);
  const [loading, setLoading] = useState(() => tokenStore.get() !== null);

  const signOut = useCallback(() => {
    tokenStore.clear();
    setToken(null);
    setUser(null);
  }, []);

  const signIn = useCallback((res: AuthResponse) => {
    tokenStore.set({ accessToken: res.accessToken, expiresAt: res.expiresAt });
    setToken(res.accessToken);
    setUser(res.user);
  }, []);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) return null;
    try {
      const me = await authApi.me();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  // 401 → oturumu kapat (router kullanıcıyı girişe yönlendirir).
  useEffect(() => {
    setUnauthorizedHandler(signOut);
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  // Sayfa yenilendiğinde kayıtlı token ile kullanıcıyı geri yükle.
  useEffect(() => {
    if (!tokenStore.get()) return;
    authApi.me()
      .then(setUser)
      .catch(() => signOut())
      .finally(() => setLoading(false));
  }, [signOut]);

  // Token süresi dolduğunda (4 saat, yenileme yok) oturumu kapat.
  useEffect(() => {
    const stored = tokenStore.get();
    if (!stored) return;
    const ms = new Date(stored.expiresAt).getTime() - Date.now();
    const id = window.setTimeout(signOut, Math.max(ms, 0));
    return () => window.clearTimeout(id);
  }, [token, signOut]);

  const value = useMemo(
    () => ({ user, token, loading, signIn, signOut, refresh }),
    [user, token, loading, signIn, signOut, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth, AuthProvider içinde kullanılmalı");
  return ctx;
}

/** Girişten sonra role göre ana sayfa (frontend-guide §2). */
export function homePathFor(user: CurrentUser | null): string {
  if (!user) return "/login";
  const has = (r: Role) => user.roles.includes(r);
  if (has("Admin")) return "/admin";
  if (has("Volunteer")) return "/volunteer";
  if (has("Student")) return "/student";
  if (has("Donor")) return "/donor";
  return "/login";
}

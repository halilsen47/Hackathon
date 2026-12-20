import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { adminComplaintsApi, privateRequestsApi } from "../api/endpoints";
import type { CurrentUser } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { cx } from "../lib/cx";
import { roleLabel } from "../lib/format";
import { useHubEvent, useRealtimeState } from "../realtime/RealtimeContext";
import { ActiveSessionBanner, NotificationCenter } from "./LiveNotices";

interface NavItem { to: string; label: string; end?: boolean; badge?: "requests" | "complaints" }

// Üst menüler: frontend-guide §6.
function navFor(user: CurrentUser | null): NavItem[] {
  const role = user?.roles[0];
  switch (role) {
    case "Student":
      return [
        { to: "/student", label: "Soru sor", end: true },
        { to: "/student/solve", label: "Fotoğrafla çöz" },
        { to: "/student/lessons", label: "Dersler" },
        { to: "/student/volunteers", label: "Gönüllüler" },
        { to: "/student/requests", label: "İsteklerim", badge: "requests" },
        { to: "/student/mentor", label: "Kariyer mentoru" },
        { to: "/student/needs", label: "İhtiyaçlarım" },
        { to: "/student/profile", label: "Profilim" },
      ];
    case "Volunteer":
      return user?.volunteerStatus === "Approved"
        ? [
            { to: "/volunteer", label: "Panel", end: true },
            { to: "/volunteer/lessons", label: "Derslerim" },
            { to: "/volunteer/requests", label: "İstekler", badge: "requests" },
            { to: "/volunteer/profile", label: "Profilim" },
          ]
        : [{ to: "/volunteer", label: "Panel", end: true }, { to: "/volunteer/profile", label: "Profilim" }];
    case "Admin":
      return [
        { to: "/admin", label: "Başvurular", end: true },
        { to: "/admin/complaints", label: "Şikâyetler", badge: "complaints" },
        { to: "/admin/needs", label: "İhtiyaçlar" },
      ];
    case "Donor":
      return [{ to: "/donor", label: "İhtiyaçlar", end: true }, { to: "/donor/pledges", label: "Taahhütlerim" }];
    default:
      return [];
  }
}

/** Menüdeki sayı rozetleri: sırası bende olan istekler / açık şikâyetler. */
function useBadges(user: CurrentUser | null) {
  const [counts, setCounts] = useState({ requests: 0, complaints: 0 });
  const role = user?.roles[0];
  const approved = role !== "Volunteer" || user?.volunteerStatus === "Approved";
  const load = useCallback(() => {
    if ((role === "Student" || role === "Volunteer") && approved) {
      privateRequestsApi.mine(true).then((l) => setCounts((c) => ({ ...c, requests: l.filter((r) => r.isMyTurn).length }))).catch(() => {});
    }
    if (role === "Admin") {
      adminComplaintsApi.list({ status: "Open", pageSize: 1 }).then((p) => setCounts((c) => ({ ...c, complaints: p.totalCount }))).catch(() => {});
    }
  }, [role, approved]);
  const { pathname } = useLocation();
  useEffect(load, [load, pathname]);
  useHubEvent("privateRequestUpdated", load);
  return counts;
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-bold tracking-tight text-stone-900">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-700 text-white">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M5 8h14M5 12h14M5 16h9" />
        </svg>
      </span>
      Eşit Eğitim
    </span>
  );
}

export function AppLayout() {
  const { user, signOut } = useAuth();
  const hub = useRealtimeState();
  const navigate = useNavigate();
  const role = user?.roles[0];
  const items = navFor(user);
  const badges = useBadges(user);
  const showBanner = role === "Student" || role === "Volunteer";

  return (
    <div className="min-h-screen">
      <NotificationCenter />
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Logo />
          <nav className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-1">
            {items.map((i) => {
              const n = i.badge ? badges[i.badge] : 0;
              return (
                <NavLink
                  key={i.to}
                  to={i.to}
                  end={i.end}
                  className={({ isActive }) => cx(
                    "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium",
                    isActive ? "bg-brand-50 text-brand-800" : "text-stone-600 hover:bg-stone-100",
                  )}
                >
                  {i.label}
                  {n > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-xs text-white" aria-label={`${n} bekleyen`}>{n}</span>}
                </NavLink>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm sm:ml-0">
            <span
              title={hub === "connected" ? "Anlık bildirimler açık" : "Anlık bildirim bağlantısı yok"}
              className={cx("size-2 rounded-full", hub === "connected" ? "bg-emerald-500" : hub === "disconnected" ? "bg-stone-300" : "bg-amber-400")}
            />
            <span className="hidden text-right leading-tight sm:block">
              <span className="block font-medium text-stone-800">{user?.fullName}</span>
              <span className="block text-xs text-stone-500">{role ? roleLabel[role] : ""}</span>
            </span>
            {role !== "Admin" && (
              <NavLink to="/complaints" className="rounded-lg px-2 py-1.5 text-stone-500 hover:bg-stone-100" title="Şikâyetlerim">Şikâyetlerim</NavLink>
            )}
            <button
              onClick={() => { signOut(); navigate("/login"); }}
              className="rounded-lg px-3 py-1.5 font-medium text-stone-600 hover:bg-stone-100"
            >
              Çıkış
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        {showBanner && <ActiveSessionBanner />}
        <Outlet />
      </main>
    </div>
  );
}

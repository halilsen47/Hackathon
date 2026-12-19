import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { roleLabel } from "../lib/format";
import { useRealtimeState } from "../realtime/RealtimeContext";
import { cx } from "../lib/cx";

interface NavItem { to: string; label: string; end?: boolean }

const NAV: Record<string, NavItem[]> = {
  Student: [
    { to: "/student", label: "Soru sor", end: true },
    { to: "/student/volunteers", label: "Gönüllüler" },
    { to: "/student/profile", label: "Profilim" },
  ],
  Volunteer: [
    { to: "/volunteer", label: "Panel", end: true },
    { to: "/volunteer/profile", label: "Profilim" },
  ],
  Admin: [{ to: "/admin", label: "Gönüllü başvuruları", end: true }],
  Donor: [{ to: "/donor", label: "İhtiyaçlar", end: true }],
};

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
  const items = role ? NAV[role] ?? [] : [];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Logo />
          <nav className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-1">
            {items.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                className={({ isActive }) => cx(
                  "whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium",
                  isActive ? "bg-brand-50 text-brand-800" : "text-stone-600 hover:bg-stone-100",
                )}
              >
                {i.label}
              </NavLink>
            ))}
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
        <Outlet />
      </main>
    </div>
  );
}

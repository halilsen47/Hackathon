import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "../api/types";
import { Spinner } from "../components/ui";
import { LandingPage } from "../pages/LandingPage";
import { homePathFor, useAuth } from "./AuthContext";

/** Giriş yapmamış kullanıcıyı girişe, yanlış roldekini kendi ana sayfasına gönderir. */
export function RequireRole({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner label="Oturum yükleniyor" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.some((r) => user.roles.includes(r))) {
    return <Navigate to={homePathFor(user)} replace />;
  }
  return <Outlet />;
}

/** Giriş yapmış kullanıcı giriş/kayıt sayfasını açarsa kendi ana sayfasına gider. */
export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}

export function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={homePathFor(user)} replace />;
}

/** "/": giriş yapmamış ziyaretçiye tanıtım sayfası, giriş yapmış kullanıcıya kendi ana sayfası. */
export function LandingOrHome() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return <LandingPage />;
}

import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { GuestOnly, HomeRedirect, RequireRole } from "./auth/guards";
import { AppLayout } from "./components/Layout";
import { AdminVolunteersPage } from "./pages/admin/AdminVolunteersPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { RegisterPage } from "./pages/auth/RegisterPage";
import { DonorHome } from "./pages/donor/DonorHome";
import { StudentProfilePage, VolunteerProfilePage } from "./pages/ProfilePages";
import { SessionRoom } from "./pages/session/SessionRoom";
import { AskPage } from "./pages/student/AskPage";
import { VolunteerDetailPage, VolunteersPage } from "./pages/student/VolunteersPage";
import { VolunteerHome } from "./pages/volunteer/VolunteerHome";
import { RealtimeProvider } from "./realtime/RealtimeContext";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <RealtimeProvider>
          <Routes>
            <Route element={<GuestOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route element={<RequireRole />}>
              <Route element={<AppLayout />}>
                <Route element={<RequireRole roles={["Student"]} />}>
                  <Route path="/student" element={<AskPage />} />
                  <Route path="/student/volunteers" element={<VolunteersPage />} />
                  <Route path="/student/volunteers/:id" element={<VolunteerDetailPage />} />
                  <Route path="/student/profile" element={<StudentProfilePage />} />
                </Route>
                <Route element={<RequireRole roles={["Volunteer"]} />}>
                  <Route path="/volunteer" element={<VolunteerHome />} />
                  <Route path="/volunteer/profile" element={<VolunteerProfilePage />} />
                </Route>
                <Route element={<RequireRole roles={["Student", "Volunteer"]} />}>
                  <Route path="/session/:questionId" element={<SessionRoom />} />
                </Route>
                <Route element={<RequireRole roles={["Admin"]} />}>
                  <Route path="/admin" element={<AdminVolunteersPage />} />
                </Route>
                <Route element={<RequireRole roles={["Donor"]} />}>
                  <Route path="/donor" element={<DonorHome />} />
                </Route>
              </Route>
            </Route>

            <Route path="/" element={<HomeRedirect />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </RealtimeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

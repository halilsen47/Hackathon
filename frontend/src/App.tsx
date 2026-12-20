import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { GuestOnly, HomeRedirect, RequireRole } from "./auth/guards";
import { AppLayout } from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import { AdminVolunteersPage } from "./pages/admin/AdminVolunteersPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { RegisterPage } from "./pages/auth/RegisterPage";
import { AdminComplaintsPage, MyComplaintsPage } from "./pages/ComplaintPages";
import { AdminNeedsPage, DonorHomePage, DonorPledgesPage, StudentNeedsPage } from "./pages/DonationPages";
import { StudentLessonsPage, VolunteerLessonsPage } from "./pages/LessonsPages";
import { StudentProfilePage, VolunteerProfilePage } from "./pages/ProfilePages";
import { RequestsPage } from "./pages/RequestsPages";
import { SessionRoom } from "./pages/session/SessionRoom";
import { AskPage } from "./pages/student/AskPage";
import { MentorPage } from "./pages/student/MentorPage";
import { SolvePage } from "./pages/student/SolvePage";
import { VolunteerDetailPage, VolunteersPage } from "./pages/student/VolunteersPage";
import { VolunteerHome } from "./pages/volunteer/VolunteerHome";
import { RealtimeProvider } from "./realtime/RealtimeContext";

// Sayfa haritası: frontend-guide §6.
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <RealtimeProvider>
          <ToastProvider>
            <Routes>
              <Route element={<GuestOnly />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
              </Route>

              <Route element={<RequireRole />}>
                <Route element={<AppLayout />}>
                  <Route element={<RequireRole roles={["Student"]} />}>
                    <Route path="/student" element={<AskPage />} />
                    <Route path="/student/solve" element={<SolvePage />} />
                    <Route path="/student/lessons" element={<StudentLessonsPage />} />
                    <Route path="/student/volunteers" element={<VolunteersPage />} />
                    <Route path="/student/volunteers/:id" element={<VolunteerDetailPage />} />
                    <Route path="/student/requests" element={<RequestsPage />} />
                    <Route path="/student/mentor" element={<MentorPage />} />
                    <Route path="/student/needs" element={<StudentNeedsPage />} />
                    <Route path="/student/profile" element={<StudentProfilePage />} />
                  </Route>
                  <Route element={<RequireRole roles={["Volunteer"]} />}>
                    <Route path="/volunteer" element={<VolunteerHome />} />
                    <Route path="/volunteer/lessons" element={<VolunteerLessonsPage />} />
                    <Route path="/volunteer/requests" element={<RequestsPage />} />
                    <Route path="/volunteer/profile" element={<VolunteerProfilePage />} />
                  </Route>
                  <Route element={<RequireRole roles={["Student", "Volunteer"]} />}>
                    <Route path="/session/:sessionId" element={<SessionRoom />} />
                  </Route>
                  <Route element={<RequireRole roles={["Student", "Volunteer", "Donor"]} />}>
                    <Route path="/complaints" element={<MyComplaintsPage />} />
                  </Route>
                  <Route element={<RequireRole roles={["Admin"]} />}>
                    <Route path="/admin" element={<AdminVolunteersPage />} />
                    <Route path="/admin/complaints" element={<AdminComplaintsPage />} />
                    <Route path="/admin/needs" element={<AdminNeedsPage />} />
                  </Route>
                  <Route element={<RequireRole roles={["Donor"]} />}>
                    <Route path="/donor" element={<DonorHomePage />} />
                    <Route path="/donor/pledges" element={<DonorPledgesPage />} />
                  </Route>
                </Route>
              </Route>

              <Route path="/" element={<HomeRedirect />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </RealtimeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

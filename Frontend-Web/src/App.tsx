import { Route, Navigate, BrowserRouter as Router, Routes } from 'react-router-dom';
import { LoginPage } from './Authentication/LoginPage';
import { SignupPage } from './Authentication/SignupPage';
import { ForgotPassword } from './Authentication/ForgotPassword';
import { ResetPassword } from './Authentication/ResetPassword';
import { AdminRoute, OfficialRoute, HomeRedirect } from './Authentication/ProtectedRoute';
import { AdminHomePage } from './SysAdmin/Dashboard/AdminHomePage';
import { SportPage } from './SysAdmin/Sports_Management/SportPage';
import { OfficialHomePage } from './Officials/Dashboard/OfficialHomePage';
import { SchedulePage } from './Officials/Schedule/SchedulePage';
import { SettingsPage } from './Officials/Settings/SettingsPage';
import { NotificationPage } from './Officials/Notification/NotificationPage';
import { ProfilePage } from './Officials/Profile/ProfilePage';
import { ViewAllMatch } from './Officials/Match/ViewAllMatch';
import { ScoresheetMatch } from './Officials/Match/ScoresheetMatch';
import { CreateMatch } from './Officials/Match/createMatch';
import { OCRLoggingPage } from './Officials/OCR/OCRLoggingPage';
import { TournamentListPage } from './Officials/Tournament/TournamentListPage';
import { TournamentBracketPage } from './Officials/Tournament/TournamentBracketPage';
import { AthletePage } from './Officials/AthleteProfiling/AthletePage';
import { LandingHomePage } from './LandingPage/pages/home';
import { LandingFeaturesPage } from './LandingPage/pages/features';
import { LandingTournamentsPage } from './LandingPage/pages/tournaments';
import { LandingMatchesPage } from './LandingPage/pages/matches';

function App() {
  return (
    <Router>
      <Routes>
        {/* Public Landing & Navigation */}
        <Route path="/" element={<LandingHomePage />} />
        <Route path="/features" element={<LandingFeaturesPage />} />
        <Route path="/public-tournaments" element={<LandingTournamentsPage />} />
        <Route path="/public-matches" element={<LandingMatchesPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* System Administrator Standalone Dashboard */}
        <Route
          path="/dashboard-admin"
          element={
            <AdminRoute>
              <AdminHomePage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/dashboard"
          element={<Navigate to="/dashboard-admin" replace />}
        />
        <Route
          path="/admin/admission"
          element={
            <AdminRoute>
              <AdminHomePage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/coaches"
          element={
            <AdminRoute>
              <AdminHomePage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/sports"
          element={
            <AdminRoute>
              <SportPage />
            </AdminRoute>
          }
        />
        <Route
          path="/admin/sport-configuration"
          element={
            <AdminRoute>
              <SportPage />
            </AdminRoute>
          }
        />
        <Route path="/admin" element={<Navigate to="/dashboard-admin" replace />} />

        {/* Tournament Officials Standalone Dashboard */}
        <Route
          path="/dashboard-official"
          element={
            <OfficialRoute>
              <OfficialHomePage />
            </OfficialRoute>
          }
        />
        {/* Route automatically goes to the dashboard based on user's role */}
        <Route path="/dashboard" element={<HomeRedirect />} />

        {/* Tournament Officials Match & Schedules Management */}
        <Route
          path="/matches"
          element={
            <OfficialRoute>
              <ViewAllMatch />
            </OfficialRoute>
          }
        />
        <Route
          path="/matches/:matchId"
          element={
            <OfficialRoute>
              <ScoresheetMatch />
            </OfficialRoute>
          }
        />
        <Route
          path="/athletes/:athleteId"
          element={
            <OfficialRoute>
              <AthletePage />
            </OfficialRoute>
          }
        />
        <Route
          path="/official/athletes/:athleteId"
          element={
            <OfficialRoute>
              <AthletePage />
            </OfficialRoute>
          }
        />
        <Route
          path="/create-match"
          element={
            <OfficialRoute>
              <CreateMatch />
            </OfficialRoute>
          }
        />
        <Route
          path="/ocr"
          element={
            <OfficialRoute>
              <OCRLoggingPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/tournaments"
          element={
            <OfficialRoute>
              <TournamentListPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/tournaments/:bracketId"
          element={
            <OfficialRoute>
              <TournamentBracketPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/schedules"
          element={
            <OfficialRoute>
              <SchedulePage />
            </OfficialRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <OfficialRoute>
              <SettingsPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <OfficialRoute>
              <NotificationPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/official/notifications"
          element={
            <OfficialRoute>
              <NotificationPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/notifications-center"
          element={
            <OfficialRoute>
              <NotificationPage />
            </OfficialRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <OfficialRoute>
              <ProfilePage />
            </OfficialRoute>
          }
        />

        {/* Fallback */}
        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </Router>
  );
}

export default App;

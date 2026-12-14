import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { PwaStatus } from '../components/PwaStatus';
import { CalendarPage } from '../pages/Calendar';
import { DashboardPage } from '../pages/Dashboard';
import { GoogleSignupPage } from '../pages/GoogleSignup';
import { LessonsPage } from '../pages/Lessons';
import { ImportLexPage } from '../pages/ImportLex';
import { LoginPage } from '../pages/Login';
import { PrivacyPage } from '../pages/Privacy';
import { ProfilePage } from '../pages/Profile';
import { ProgressPage } from '../pages/Progress';
import { RegisterPage } from '../pages/Register';
import { SubjectDetailPage } from '../pages/SubjectDetail';
import { SubjectsPage } from '../pages/Subjects';
import { WorkPage } from '../pages/Work';
import { PublicOnly, RequireAdmin, RequireAuth } from './guards';

// Tutor (react-markdown), Plano de estudos e Admin só são baixados quando a rota é aberta.
const lazyNamed = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) =>
  lazy(async () => ({ default: (await load())[key] }));
const TutorPage = lazyNamed(() => import('../pages/Tutor'), 'TutorPage');
const StudyPlanPage = lazyNamed(() => import('../pages/StudyPlan'), 'StudyPlanPage');
const StudyDiagnosticPage = lazyNamed(() => import('../pages/StudyDiagnostic'), 'StudyDiagnosticPage');
const AdminLayout = lazyNamed(() => import('../pages/admin/AdminLayout'), 'AdminLayout');
const AdminOverviewPage = lazyNamed(() => import('../pages/admin/Overview'), 'AdminOverviewPage');
const AdminUsersPage = lazyNamed(() => import('../pages/admin/Users'), 'AdminUsersPage');
const AdminAccessLogsPage = lazyNamed(() => import('../pages/admin/AccessLogs'), 'AdminAccessLogsPage');
const AdminSessionsPage = lazyNamed(() => import('../pages/admin/Sessions'), 'AdminSessionsPage');

/** A antiga tela Aulas virou Trabalhos (ADR 0004): `/aulas` continua valendo para favoritos e atalhos do PWA. */
function ToTrabalhos() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/trabalhos', search, hash }} replace />;
}

export function App() {
  return (
    <>
      <PwaStatus />
      <Routes>
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/cadastro" element={<RegisterPage />} />
        </Route>
        {/* Fora dos guardas: o aviso é lido antes de criar a conta, e a conta Google ainda não existe quando a tela abre. */}
        <Route path="/privacidade" element={<PrivacyPage />} />
        <Route path="/cadastro/google" element={<GoogleSignupPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="disciplinas" element={<SubjectsPage />} />
            <Route path="disciplinas/:id" element={<SubjectDetailPage />} />
            <Route path="trabalhos" element={<LessonsPage />} />
            <Route path="trabalhos/:id" element={<WorkPage />} />
            <Route path="aulas" element={<ToTrabalhos />} />
            <Route path="importar-lex" element={<ImportLexPage />} />
            <Route path="calendario" element={<CalendarPage />} />
            <Route path="tutor/:threadId?" element={<TutorPage />} />
            <Route path="progresso" element={<ProgressPage />} />
            <Route path="plano" element={<StudyPlanPage />} />
            <Route path="plano/diagnostico" element={<StudyDiagnosticPage />} />
            <Route path="perfil" element={<ProfilePage />} />
            <Route element={<RequireAdmin />}>
              <Route path="admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="usuarios" element={<AdminUsersPage />} />
                <Route path="acessos" element={<AdminAccessLogsPage />} />
                <Route path="sessoes" element={<AdminSessionsPage />} />
              </Route>
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

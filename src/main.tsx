import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/noto-serif-sc/400.css';
import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/teacher.css';
import { AuthProvider, useAuth } from './auth';
import { AskAiProvider } from './askAiContext';
import { ThemeProvider } from './theme';
import { AppLayout } from './components/Layout';
import { LoginPage } from './pages/Login';
import { CaptureUploadPage } from './pages/CaptureUpload';
import { MistakeListPage } from './pages/MistakeList';
import { MistakeFormPage } from './pages/MistakeForm';
import { MistakeDetailPage } from './pages/MistakeDetail';
import { MistakeExplainPage } from './pages/MistakeExplain';
import { PaperSelectPage } from './pages/PaperSelect';
import { ProfilePage } from './pages/Profile';
import { LearningArchivePage } from './pages/LearningArchive';
import { PracticeListPage, PracticeSessionPage } from './pages/PracticeSession';
import { StudentAssignmentDetailPage, StudentAssignmentListPage } from './pages/StudentAssignments';
import { TeacherClassesPage, TeacherDashboardPage } from './pages/TeacherDashboard';
import { TeacherAssignmentNewPage } from './pages/TeacherAssignmentNew';
import { TeacherAssignmentStatsPage } from './pages/TeacherAssignmentStats';
import { TeacherMessagesPage } from './pages/TeacherMessages';
import { TeacherExamDetailPage, TeacherExamsPage } from './pages/TeacherExams';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="loading">加载中…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function RequireTeacher({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading">加载中…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'teacher') return <Navigate to="/assignments" replace />;
  return children;
}

function RoleHomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading">加载中…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'teacher' ? '/teacher' : '/assignments'} replace />;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        {/* 学生端路由 */}
        <Route path="/assignments" element={<StudentAssignmentListPage />} />
        <Route path="/assignments/:id" element={<StudentAssignmentDetailPage />} />
        <Route path="/archive" element={<LearningArchivePage />} />
        <Route path="/practice" element={<PracticeListPage />} />
        <Route path="/practice/:id" element={<PracticeSessionPage />} />
        <Route path="/capture" element={<CaptureUploadPage />} />
        <Route path="/mistakes" element={<MistakeListPage />} />
        <Route path="/mistakes/new" element={<Navigate to="/capture" replace />} />
        <Route path="/mistakes/:id" element={<MistakeDetailPage />} />
        <Route path="/mistakes/:id/edit" element={<MistakeFormPage />} />
        <Route path="/papers/new" element={<Navigate to="/capture" replace />} />
        <Route path="/papers/:id" element={<PaperSelectPage />} />
        <Route path="/profile" element={<ProfilePage />} />

        {/* 教师端路由 */}
        <Route
          path="/teacher"
          element={
            <RequireTeacher>
              <TeacherDashboardPage />
            </RequireTeacher>
          }
        />
        <Route
          path="/teacher/classes"
          element={
            <RequireTeacher>
              <TeacherClassesPage />
            </RequireTeacher>
          }
        />
        <Route
          path="/teacher/assignments/new"
          element={
            <RequireTeacher>
              <TeacherAssignmentNewPage />
            </RequireTeacher>
          }
        />
        <Route
          path="/teacher/assignments/:id"
          element={
            <RequireTeacher>
              <TeacherAssignmentStatsPage />
            </RequireTeacher>
          }
        />
        <Route
          path="/teacher/messages"
          element={
            <RequireTeacher>
              <TeacherMessagesPage />
            </RequireTeacher>
          }
        />
        <Route
          path="/teacher/exams"
          element={
            <RequireTeacher>
              <TeacherExamsPage />
            </RequireTeacher>
          }
        />
        <Route
          path="/teacher/exams/:id"
          element={
            <RequireTeacher>
              <TeacherExamDetailPage />
            </RequireTeacher>
          }
        />
      </Route>
      <Route
        path="/mistakes/:id/explain"
        element={
          <RequireAuth>
            <MistakeExplainPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<RoleHomeRedirect />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <AskAiProvider>
            <App />
          </AskAiProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);

import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAskAi } from '../askAiContext';
import { useAuth } from '../auth';
import { useTheme } from '../theme';
import { AskAiSidebar } from './AskAiSidebar';

export function ThemeToggleButton() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      className="theme-toggle-btn"
      onClick={toggleTheme}
      aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
      title={isDark ? '切换到浅色模式' : '切换到深色模式'}
    >
      <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
      <span>{isDark ? '浅色' : '深色'}</span>
    </button>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <span className="wordmark-glyph">学</span>
      steam学习助手
    </span>
  );
}

export function Footer() {
  return (
    <footer className="footer no-print">
      <div className="container">
        <Wordmark />
        <div className="stack" style={{ gap: 4 }}>
          <span>师生协同 AI 教学闭环 · 作业透明诊断 · 沪教版精准出卷</span>
          <span style={{ color: 'var(--muted-soft)' }}>原卷与错题图片默认私有保护</span>
        </div>
      </div>
    </footer>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { isOpen, toggle } = useAskAi();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const isTeacher = user?.role === 'teacher';
  const unread = user?.unread_messages ?? 0;

  return (
    <>
      <header className={`top-nav no-print${open ? ' open' : ''}`}>
        <div className="container">
          <NavLink to={isTeacher ? '/teacher' : '/assignments'} onClick={close}>
            <Wordmark />
          </NavLink>
          <button className="btn btn-secondary btn-sm nav-toggle" onClick={() => setOpen(!open)} aria-label="菜单">
            {open ? '关闭' : '菜单'}
          </button>
          {isTeacher ? (
            <nav className="nav-links">
              <NavLink to="/teacher" end className="nav-link" onClick={close}>
                教学看板
              </NavLink>
              <NavLink to="/teacher/assignments/new" className="nav-link" onClick={close}>
                发布作业
              </NavLink>
              <NavLink to="/teacher/messages" className="nav-link" onClick={close}>
                学生留言
                {unread > 0 && <span className="nav-badge">{unread}</span>}
              </NavLink>
              <NavLink to="/teacher/exams" className="nav-link" onClick={close}>
                一键出卷
              </NavLink>
              <NavLink to="/teacher/classes" className="nav-link" onClick={close}>
                班级管理
              </NavLink>
            </nav>
          ) : (
            <nav className="nav-links">
              <NavLink to="/assignments" className="nav-link" onClick={close}>
                班级作业
                {unread > 0 && <span className="nav-badge">{unread}</span>}
              </NavLink>
              <NavLink to="/archive" className="nav-link" onClick={close}>
                学习档案
              </NavLink>
              <NavLink to="/mistakes" end className="nav-link" onClick={close}>
                错题本
              </NavLink>
              <NavLink to="/capture" className="nav-link" onClick={close}>
                拍照录题
              </NavLink>
              <NavLink to="/profile" className="nav-link" onClick={close}>
                个人资料
              </NavLink>
            </nav>
          )}
          <div className="spacer" />
          <div className="row nav-right">
            <ThemeToggleButton />
            {!isTeacher && (
              <button
                type="button"
                className={`ask-ai-trigger${isOpen ? ' active' : ''}`}
                onClick={toggle}
                title="打开/收起问问 AI 侧边提问框 (Ctrl+K)"
              >
                <span>✦ 问问 AI</span>
              </button>
            )}
            <span className="nav-user">
              {isTeacher ? '教师 · ' : ''}
              {user?.nickname}
            </span>
            <button
              className="btn btn-text"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
            >
              退出
            </button>
          </div>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <Footer />
      {!isTeacher && <AskAiSidebar />}
    </>
  );
}

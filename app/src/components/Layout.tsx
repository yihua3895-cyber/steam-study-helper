import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAskAi } from '../askAiContext';
import { useAuth } from '../auth';
import { AskAiSidebar } from './AskAiSidebar';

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
    <footer className="footer">
      <div className="container">
        <Wordmark />
        <div className="stack" style={{ gap: 4 }}>
          <span>学习档案 · 错题本 · 个性化变式练习</span>
          <span style={{ color: 'var(--muted-soft)' }}>原卷与错题图片默认仅自己可见</span>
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

  return (
    <>
      <header className={`top-nav${open ? ' open' : ''}`}>
        <div className="container">
          <NavLink to="/mistakes" onClick={close}>
            <Wordmark />
          </NavLink>
          <button className="btn btn-secondary btn-sm nav-toggle" onClick={() => setOpen(!open)} aria-label="菜单">
            {open ? '关闭' : '菜单'}
          </button>
          <nav className="nav-links">
            <NavLink to="/archive" className="nav-link" onClick={close}>
              学习档案
            </NavLink>
            <NavLink to="/mistakes" end className="nav-link" onClick={close}>
              错题本
            </NavLink>
            <NavLink to="/mistakes/new" className="nav-link" onClick={close}>
              拍单题
            </NavLink>
            <NavLink to="/papers/new" className="nav-link" onClick={close}>
              传整张试卷
            </NavLink>
            <NavLink to="/profile" className="nav-link" onClick={close}>
              个人资料
            </NavLink>
          </nav>
          <div className="spacer" />
          <div className="row nav-right">
            <button
              type="button"
              className={`ask-ai-trigger${isOpen ? ' active' : ''}`}
              onClick={toggle}
              title="打开/收起问问 AI 侧边提问框 (Ctrl+K)"
            >
              <span>✦ 问问 AI</span>
            </button>
            <span className="nav-user">{user?.nickname}</span>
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
      <AskAiSidebar />
    </>
  );
}

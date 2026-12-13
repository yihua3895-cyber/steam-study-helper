import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';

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
          <span>错题本 · 个人资料 · 本地试点版 v0.1</span>
          <span style={{ color: 'var(--muted-soft)' }}>原卷与错题图片默认仅自己可见</span>
        </div>
      </div>
    </footer>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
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
    </>
  );
}

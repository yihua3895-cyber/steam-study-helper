import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Footer, ThemeToggleButton, Wordmark } from '../components/Layout';

export function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? '/mistakes';
  if (user) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (mode === 'login') await login(username.trim(), password);
      else await register(username.trim(), password, nickname.trim());
      navigate(from, { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="top-nav">
        <div className="container">
          <Wordmark />
          <div className="spacer" />
          <ThemeToggleButton />
        </div>
      </header>
      <main>
        <div className="container login-hero">
          <section>
            <p className="caption-upper">高一上 · 错题本试点</p>
            <h1 className="display-xl">把每一道错题，变成下次会做的题。</h1>
            <p className="lead">拍下做错的题，记下当时卡在哪一步、为什么错。复习时先遮住答案自己重做，再决定它是否真的订正了。</p>
            <ul className="login-points">
              <li>
                <span className="num">1</span>
                <span>上传错题照片，题干和答案可以用 LaTeX 写公式</span>
              </li>
              <li>
                <span className="num">2</span>
                <span>标出错因和知识点，错题本按状态、知识点筛选</span>
              </li>
              <li>
                <span className="num">3</span>
                <span>遮住答案重做，订正完再标记为已订正</span>
              </li>
            </ul>
          </section>

          <section className="card login-card">
            <div className="tabs" style={{ marginBottom: 24 }}>
              <button className={`tab${mode === 'login' ? ' active' : ''}`} onClick={() => (setMode('login'), setErr(''))}>
                登录
              </button>
              <button className={`tab${mode === 'register' ? ' active' : ''}`} onClick={() => (setMode('register'), setErr(''))}>
                注册
              </button>
            </div>
            <form className="stack" onSubmit={submit}>
              <h2 className="display-sm">{mode === 'login' ? '欢迎回来' : '创建学生账号'}</h2>
              <div className="field">
                <label htmlFor="username">用户名</label>
                <input
                  id="username"
                  className="input"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={mode === 'register' ? '3～20 位字母、数字或下划线' : ''}
                  required
                />
              </div>
              {mode === 'register' && (
                <div className="field">
                  <label htmlFor="nickname">昵称</label>
                  <input id="nickname" className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="选填" />
                </div>
              )}
              <div className="field">
                <label htmlFor="password">密码</label>
                <input
                  id="password"
                  type="password"
                  className="input"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? '至少 8 位' : ''}
                  required
                />
              </div>
              {err && <div className="form-error">{err}</div>}
              <button className="btn btn-primary btn-block" disabled={busy}>
                {busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
              </button>
              {mode === 'login' && <div className="demo-note">本地测试可用演示账号，账号密码见 app/seed/README.md。</div>}
            </form>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}

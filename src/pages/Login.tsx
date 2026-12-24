import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { UserRole } from '../api';
import { useAuth } from '../auth';
import { Footer, ThemeToggleButton, Wordmark } from '../components/Layout';

const DEMO_ACCOUNTS = [
  { label: '王老师（教师端）', username: 'teacher_wang', password: 'demo-tw-2026', desc: '看学情热力图 / 收留言 / 一键出卷' },
  { label: '小明（高一3班学生）', username: 'xiaoming', password: 'demo-xm-2026', desc: '做班级作业 / 问AI / 留给老师' },
  { label: '小红（高一5班学生）', username: 'xiaohong', password: 'demo-xh-2026', desc: '测试邀请码 SH2026 入班' },
];

export function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<UserRole>('student');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const requestedFrom = (location.state as { from?: string } | null)?.from;
  const defaultHome = (u: { role?: UserRole } | null) => (u?.role === 'teacher' ? '/teacher' : '/assignments');

  if (user) {
    const dest =
      requestedFrom &&
      requestedFrom !== '/login' &&
      !(user.role === 'student' && requestedFrom.startsWith('/teacher'))
        ? requestedFrom
        : defaultHome(user);
    return <Navigate to={dest} replace />;
  }

  const doLogin = async (u: string, p: string) => {
    setErr('');
    setBusy(true);
    try {
      const loggedIn = await login(u.trim(), p);
      navigate(defaultHome(loggedIn), { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await doLogin(username, password);
      return;
    }
    setErr('');
    setBusy(true);
    try {
      const created = await register(username.trim(), password, nickname.trim(), role);
      navigate(defaultHome(created), { replace: true });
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
            <p className="caption-upper">沪教版高中数学 · 师生协同 AI 教学闭环</p>
            <h1 className="display-xl">让 AI 辅导透明化，让真实薄弱点被看见。</h1>
            <p className="lead">
              学生做作业卡壳时获得苏格拉底式启发而非直接抄答案；教师端实时洞察全班查题热力、共性错因与学生留言，并一键生成精准补漏卷。
            </p>
            <ul className="login-points">
              <li>
                <span className="num">1</span>
                <span>支持 Word / PDF / Markdown / 拍照整卷多格式导入，自动分离答案并锚定沪教版 30 知识点</span>
              </li>
              <li>
                <span className="num">2</span>
                <span>作业内受控 AI 引导 + 拍照录题自动撞库归因，AI 没问明白一键带对话上下文留言给老师</span>
              </li>
              <li>
                <span className="num">3</span>
                <span>课前 5 分钟学情热力看板 + 针对高频薄弱点一键出卷（A4 排版打印 / 一键发布补漏作业）</span>
              </li>
            </ul>
          </section>

          <section className="card login-card">
            <div className="tabs" style={{ marginBottom: 24 }}>
              <button className={`tab${mode === 'login' ? ' active' : ''}`} onClick={() => (setMode('login'), setErr(''))}>
                登录
              </button>
              <button
                className={`tab${mode === 'register' ? ' active' : ''}`}
                onClick={() => (setMode('register'), setErr(''))}
              >
                注册
              </button>
            </div>
            <form className="stack" onSubmit={submit}>
              <h2 className="display-sm">{mode === 'login' ? '欢迎回来' : '创建账号'}</h2>

              {mode === 'register' && (
                <div className="field">
                  <label>账号身份</label>
                  <div className="role-switch">
                    <button
                      type="button"
                      className={`role-option${role === 'student' ? ' active' : ''}`}
                      onClick={() => setRole('student')}
                    >
                      学生账号
                    </button>
                    <button
                      type="button"
                      className={`role-option${role === 'teacher' ? ' active' : ''}`}
                      onClick={() => setRole('teacher')}
                    >
                      教师账号
                    </button>
                  </div>
                </div>
              )}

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
                  <label htmlFor="nickname">{role === 'teacher' ? '教师称呼' : '昵称'}</label>
                  <input
                    id="nickname"
                    className="input"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder={role === 'teacher' ? '例如：王老师' : '选填'}
                  />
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

              {mode === 'login' && (
                <div className="demo-switcher">
                  <div className="caption">演示模式一键体验（点击直接登录）：</div>
                  <div className="demo-btn-list">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.username}
                        type="button"
                        className="demo-acc-btn"
                        disabled={busy}
                        onClick={() => {
                          setUsername(acc.username);
                          setPassword(acc.password);
                          void doLogin(acc.username, acc.password);
                        }}
                      >
                        <strong>{acc.label}</strong>
                        <span>{acc.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, STATUS_LABEL, type Profile, type Stats, type Status } from '../api';
import { useAuth } from '../auth';

export function ProfilePage() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pw, setPw] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Profile>('/profile').then(setProfile, (e) => setMsg({ ok: false, text: (e as Error).message }));
    api<Stats>('/stats').then(setStats, () => undefined);
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setMsg(null);
    try {
      setProfile(await api<Profile>('/profile', { method: 'PUT', json: profile }));
      await refresh();
      setMsg({ ok: true, text: '已保存' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (pw.newPassword !== pw.confirm) {
      setPwMsg({ ok: false, text: '两次输入的新密码不一致' });
      return;
    }
    try {
      await api('/profile/password', { method: 'PUT', json: { oldPassword: pw.oldPassword, newPassword: pw.newPassword } });
      setPw({ oldPassword: '', newPassword: '', confirm: '' });
      setPwMsg({ ok: true, text: '密码已修改' });
    } catch (e) {
      setPwMsg({ ok: false, text: (e as Error).message });
    }
  };

  if (!profile) return <div className="loading">{msg?.text ?? '加载中…'}</div>;
  const field = (key: keyof Profile) => ({
    value: profile[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setProfile({ ...profile, [key]: e.target.value }),
  });

  return (
    <div className="container page">
      <div className="page-head">
        <div>
          <p className="caption-upper">@{profile.username}</p>
          <h1 className="display-lg">{profile.nickname || profile.username}</h1>
          <p className="muted">{[profile.school, profile.grade, profile.class_name].filter(Boolean).join(' · ') || '还没有填写学校和班级'}</p>
        </div>
      </div>

      <div className="profile-grid">
        <div className="stack" style={{ gap: 24 }}>
          <form className="card stack" onSubmit={save}>
            <h2 className="title-lg">个人资料</h2>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="nickname">昵称</label>
                <input id="nickname" className="input" maxLength={30} {...field('nickname')} />
              </div>
              <div className="field">
                <label htmlFor="school">学校</label>
                <input id="school" className="input" maxLength={60} {...field('school')} />
              </div>
              <div className="field">
                <label htmlFor="grade">年级</label>
                <input id="grade" className="input" maxLength={20} placeholder="例如：高一" {...field('grade')} />
              </div>
              <div className="field">
                <label htmlFor="class_name">班级</label>
                <input id="class_name" className="input" maxLength={20} placeholder="例如：3 班" {...field('class_name')} />
              </div>
            </div>
            <div className="row">
              <button className="btn btn-primary" disabled={busy}>
                {busy ? '保存中…' : '保存资料'}
              </button>
              {msg && <span className={msg.ok ? 'form-ok' : 'form-error'}>{msg.text}</span>}
            </div>
          </form>

          <form className="card stack" onSubmit={changePassword}>
            <h2 className="title-lg">修改密码</h2>
            <div className="field">
              <label htmlFor="old">当前密码</label>
              <input
                id="old"
                type="password"
                className="input"
                autoComplete="current-password"
                value={pw.oldPassword}
                onChange={(e) => setPw({ ...pw, oldPassword: e.target.value })}
                required
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="new">新密码</label>
                <input
                  id="new"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  placeholder="至少 8 位"
                  value={pw.newPassword}
                  onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="confirm">再输入一次</label>
                <input
                  id="confirm"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  value={pw.confirm}
                  onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="row">
              <button className="btn btn-secondary">修改密码</button>
              {pwMsg && <span className={pwMsg.ok ? 'form-ok' : 'form-error'}>{pwMsg.text}</span>}
            </div>
          </form>
        </div>

        <section className="card-dark">
          <p className="caption-upper" style={{ color: 'var(--on-dark-soft)' }}>
            我的错题
          </p>
          <div className="big-number">{stats?.total ?? '—'}</div>
          <div className="stat-row">
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <div key={s} className="stat">
                <div className="n">{stats?.counts[s] ?? 0}</div>
                <div className="caption">
                  <span className={`dot dot-${s}`} style={{ marginRight: 6 }} />
                  {STATUS_LABEL[s]}
                </div>
              </div>
            ))}
          </div>
          <h3 className="title-sm" style={{ marginBottom: 12 }}>
            出错最多的知识点
          </h3>
          {stats && stats.topKnowledgePoints.length > 0 ? (
            <ol className="kp-rank">
              {stats.topKnowledgePoints.map((k) => (
                <li key={k.id}>
                  <span>
                    <span style={{ color: 'var(--on-dark-soft)' }}>{k.chapter} · </span>
                    {k.name}
                  </span>
                  <span className="count">{k.n} 题</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted body-sm">
              给错题标上知识点后，这里会显示你最常错的地方。
              <br />
              <Link to="/mistakes/new" style={{ color: 'var(--accent-amber)' }}>
                去上传错题
              </Link>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

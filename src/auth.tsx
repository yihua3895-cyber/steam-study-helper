import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler, type User, type UserRole } from './api';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User | null>;
  register: (username: string, password: string, nickname: string, role?: UserRole) => Promise<User | null>;
  logout: () => Promise<void>;
  refresh: () => Promise<User | null>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<User | null> => {
    try {
      const { user } = await api<{ user: User }>('/auth/me');
      setUser(user);
      return user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    refresh().finally(() => setLoading(false));
    return () => setUnauthorizedHandler(null);
  }, [refresh]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const sync = async () => {
      if (document.hidden) return;
      try {
        const { user: current } = await api<{ user: User }>('/auth/me');
        if (!cancelled && current.unread_messages !== user.unread_messages) setUser(current);
      } catch {
        // 保留当前会话，网络恢复后重试。
      }
    };
    const timer = window.setInterval(sync, 60000);
    window.addEventListener('focus', sync);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [user]);

  const login = async (username: string, password: string) => {
    await api('/auth/login', { method: 'POST', json: { username, password } });
    return await refresh();
  };
  const register = async (username: string, password: string, nickname: string, role: UserRole = 'student') => {
    await api('/auth/register', { method: 'POST', json: { username, password, nickname, role } });
    return await refresh();
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, loading, login, register, logout, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { HskVersion, UserProfile } from '@hanzigo/shared';
import { apiRequest } from '../lib/api';

interface AppContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  hskVersion: HskVersion;
  setHskVersion: (v: HskVersion) => void;
  token: string | null;
  user: UserProfile | null;
  setSession: (token: string | null, user: UserProfile | null) => void;
  logout: () => void;
  isOnline: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('hanzigo_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [hskVersion, setHskVersionState] = useState<HskVersion>(() => {
    const saved = localStorage.getItem('hanzigo_hsk_version');
    return saved === '2.0' ? '2.0' : '3.0';
  });

  const [token, setToken] = useState<string | null>(() => localStorage.getItem('hanzigo_token'));
  const [user, setUser] = useState<UserProfile | null>(() => {
    const raw = localStorage.getItem('hanzigo_user');
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  });

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('hanzigo_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    apiRequest<{ user: UserProfile }>('/auth/me', {}, token)
      .then((res) => {
        setUser(res.user);
        localStorage.setItem('hanzigo_user', JSON.stringify(res.user));
      })
      .catch(() => {
        // Offline or expired token: keep local profile if offline, clear if unauthorized online
      });
  }, [token]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const setHskVersion = (v: HskVersion) => {
    setHskVersionState(v);
    localStorage.setItem('hanzigo_hsk_version', v);
    if (token) {
      apiRequest<{ user: UserProfile }>(
        '/auth/profile',
        { method: 'PATCH', body: JSON.stringify({ preferredHskVersion: v }) },
        token
      )
        .then((res) => {
          setUser(res.user);
          localStorage.setItem('hanzigo_user', JSON.stringify(res.user));
        })
        .catch(() => {});
    }
  };

  const setSession = (newToken: string | null, newUser: UserProfile | null) => {
    setToken(newToken);
    setUser(newUser);
    if (newToken && newUser) {
      localStorage.setItem('hanzigo_token', newToken);
      localStorage.setItem('hanzigo_user', JSON.stringify(newUser));
      setHskVersionState(newUser.preferredHskVersion);
      localStorage.setItem('hanzigo_hsk_version', newUser.preferredHskVersion);
    } else {
      localStorage.removeItem('hanzigo_token');
      localStorage.removeItem('hanzigo_user');
    }
  };

  const logout = () => {
    if (token) {
      apiRequest('/auth/logout', { method: 'POST' }, token).catch(() => {});
    }
    setSession(null, null);
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        hskVersion,
        setHskVersion,
        token,
        user,
        setSession,
        logout,
        isOnline,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setMemoryToken } from '../lib/api';
import type { AppNotification, User } from '../types';

interface OtpRequestResponse {
  ok: boolean;
  delivery: 'email';
  expiresInSeconds: number;
  message?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  campusCollegeName: string;
  setCampusCollegeName: React.Dispatch<React.SetStateAction<string>>;
  notifications: AppNotification[];
  unreadCount: number;
  refreshSession: () => Promise<User | null>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  login: (email: string, password: string, portal?: 'student' | 'admin') => Promise<User>;
  requestOtp: (payload: {
    email: string;
    purpose: 'login' | 'register' | 'verify_email';
    portal?: 'student' | 'admin';
  }) => Promise<OtpRequestResponse>;
  loginWithOtp: (email: string, otp: string, portal?: 'student' | 'admin') => Promise<User>;
  verifyAccountEmail: (otp: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    studentId: string;
    collegeName: string;
    otp: string;
    department?: string;
    phone?: string;
  }) => Promise<User>;
  setupAdmin: (payload: {
    name: string;
    email: string;
    password: string;
    accessCode?: string;
    department?: string;
    collegeName?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [campusCollegeName, setCampusCollegeName] = useState('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiRequest<{ notifications: AppNotification[] }>('/api/notifications');
      setNotifications(data.notifications);
    } catch {
      // Ignore transient polling errors
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: User }>('/api/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      setNotifications([]);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
    apiRequest<{ collegeName: string }>('/api/settings/college')
      .then((res) => setCampusCollegeName(res.collegeName || ''))
      .catch(() => {});
  }, [refreshSession]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return;
    }
    void refreshNotifications();
    const timer = window.setInterval(() => {
      void refreshNotifications();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [user, refreshNotifications]);

  const login = async (email: string, password: string, portal?: 'student' | 'admin') => {
    const data = await apiRequest<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, portal }),
    });
    setMemoryToken(data.token);
    setUser(data.user);
    void refreshNotifications();
    return data.user;
  };

  const requestOtp = async (payload: {
    email: string;
    purpose: 'login' | 'register' | 'verify_email';
    portal?: 'student' | 'admin';
  }) => {
    return apiRequest<OtpRequestResponse>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  };

  const loginWithOtp = async (email: string, otp: string, portal?: 'student' | 'admin') => {
    const data = await apiRequest<{ user: User; token: string }>('/api/auth/otp/verify-login', {
      method: 'POST',
      body: JSON.stringify({ email, otp, portal }),
    });
    setMemoryToken(data.token);
    setUser(data.user);
    void refreshNotifications();
    return data.user;
  };

  const verifyAccountEmail = async (otp: string) => {
    const data = await apiRequest<{ user: User }>('/api/auth/otp/verify-email', {
      method: 'POST',
      body: JSON.stringify({ otp }),
    });
    setUser(data.user);
    return data.user;
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    studentId: string;
    collegeName: string;
    otp: string;
    department?: string;
    phone?: string;
  }) => {
    const data = await apiRequest<{ user: User; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setMemoryToken(data.token);
    setUser(data.user);
    void refreshNotifications();
    return data.user;
  };

  const setupAdmin = async (payload: {
    name: string;
    email: string;
    password: string;
    accessCode?: string;
    department?: string;
    collegeName?: string;
  }) => {
    const data = await apiRequest<{ user: User; token: string }>('/api/auth/admin-setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setMemoryToken(data.token);
    setUser(data.user);
    if (payload.collegeName?.trim()) {
      setCampusCollegeName(payload.collegeName.trim());
    }
    void refreshNotifications();
    return data.user;
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      setMemoryToken(null);
      setUser(null);
      setNotifications([]);
    }
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.notificationId === id ? { ...n, read: true } : n)));
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
  };

  const markAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        campusCollegeName,
        setCampusCollegeName,
        notifications,
        unreadCount,
        refreshSession,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        login,
        requestOtp,
        loginWithOtp,
        verifyAccountEmail,
        register,
        setupAdmin,
        logout,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  apiRequest,
  setOnUnauthorizedListener,
} from './api-client';
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from './auth-storage';
import { AuthResponseData, User } from './types';

interface LoginInput {
  email: string;
  password: string;
}

interface RegisterInput {
  email: string;
  password: string;
  fullName?: string;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(() => {
    clearAccessToken();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const refreshProfile = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const profile = await apiRequest<User>('/auth/me');
      setUser(profile);
    } catch {
      clearAccessToken();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setOnUnauthorizedListener(() => {
      setUser(null);
      queryClient.clear();
    });
    void refreshProfile();

    return () => {
      setOnUnauthorizedListener(null);
    };
  }, [queryClient, refreshProfile]);

  const login = useCallback(
    async (input: LoginInput): Promise<User> => {
      const res = await apiRequest<AuthResponseData>('/auth/login', {
        method: 'POST',
        body: input,
        skipAuth: true,
      });
      setAccessToken(res.accessToken);
      setUser(res.user);
      queryClient.clear();
      return res.user;
    },
    [queryClient],
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<User> => {
      const res = await apiRequest<AuthResponseData>('/auth/register', {
        method: 'POST',
        body: input,
        skipAuth: true,
      });
      setAccessToken(res.accessToken);
      setUser(res.user);
      queryClient.clear();
      return res.user;
    },
    [queryClient],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshProfile,
    }),
    [user, isLoading, login, register, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

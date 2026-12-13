"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  type AuthTokenResponse,
  apiRequest,
  configureSession,
  refreshSession,
  rememberAccessToken,
} from "@/lib/api";

type AuthContextValue = {
  accessToken: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [accessToken, setAccessTokenState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const applyToken = useCallback((token: string | null) => {
    rememberAccessToken(token);
    setAccessTokenState(token);
  }, []);

  useEffect(() => {
    configureSession({ onToken: applyToken, onExpired: () => applyToken(null) });
    return () => configureSession(null);
  }, [applyToken]);

  const restoreSession = useCallback(async () => {
    try {
      const data = await refreshSession();
      applyToken(data.token);
    } catch {
      applyToken(null);
    } finally {
      setIsLoading(false);
    }
  }, [applyToken]);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<AuthTokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    applyToken(data.token);
  }, [applyToken]);

  const logout = useCallback(async () => {
    try {
      await apiRequest<{ loggedOut: boolean }>("/auth/logout", { method: "POST" });
    } finally {
      applyToken(null);
    }
  }, [applyToken]);

  const value = useMemo<AuthContextValue>(() => ({
    accessToken,
    isLoading,
    isAuthenticated: Boolean(accessToken),
    login,
    logout,
  }), [accessToken, isLoading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

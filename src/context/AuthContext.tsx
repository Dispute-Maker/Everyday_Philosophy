import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, setUnauthorizedHandler } from "../api/client";
import type { AuthUser } from "../types";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  setUser: (user: AuthUser | null) => void;
  signin: (
    email: string,
    password: string
  ) => Promise<{
    user: AuthUser | null;
    linked?: boolean;
    next?: string;
    linkWarning?: string;
  }>;
  signup: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const authVersionRef = useRef<number>(0);

  const setUser = useCallback((nextUser: AuthUser | null) => {
    authVersionRef.current += 1;
    setUserState(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    const requestVersion = authVersionRef.current;
    try {
      const data = await api.getMe();
      if (authVersionRef.current !== requestVersion) {
        return null;
      }
      const nextUser = data?.user || null;
      setUserState(nextUser);
      return nextUser;
    } catch (err) {
      if (
        authVersionRef.current === requestVersion &&
        err instanceof ApiError &&
        err.status === 401
      ) {
        setUserState(null);
        return null;
      }
      // Do not clear an existing authenticated session on transient network/5xx errors
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const verifySessionRef = useRef<Promise<void> | null>(null);

  const verifySessionAfterUnauthorized = useCallback(() => {
    if (verifySessionRef.current) {
      return;
    }
    const requestVersion = authVersionRef.current;
    const task = api
      .getMe()
      .then((data) => {
        if (authVersionRef.current !== requestVersion) {
          return;
        }
        const nextUser = data?.user || null;
        if (!nextUser) {
          authVersionRef.current += 1;
          setUserState(null);
        } else {
          setUserState(nextUser);
        }
      })
      .catch((err) => {
        if (
          authVersionRef.current === requestVersion &&
          err instanceof ApiError &&
          err.status === 401
        ) {
          authVersionRef.current += 1;
          setUserState(null);
        }
        // Never clear the authenticated session on transient 403/404/408/413/429/500/503 or network errors
      })
      .finally(() => {
        if (verifySessionRef.current === task) {
          verifySessionRef.current = null;
        }
      });

    verifySessionRef.current = task;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((info) => {
      if (info.status === 401) {
        verifySessionAfterUnauthorized();
      }
    });
    void refreshUser();
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [refreshUser, verifySessionAfterUnauthorized]);

  const signin = useCallback(async (email: string, password: string) => {
    const data = await api.signin({ email, password });
    authVersionRef.current += 1;
    const nextUser = data.user || null;
    setUserState(nextUser);
    setLoading(false);
    return {
      user: nextUser,
      linked: data.linked,
      next: data.next,
      linkWarning: data.linkWarning,
    };
  }, []);

  const signup = useCallback(
    async (fullName: string, email: string, password: string) => {
      const data = await api.signup({ fullName, email, password });
      authVersionRef.current += 1;
      setUserState(data.user);
      setLoading(false);
      return data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      authVersionRef.current += 1;
      setUserState(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, refreshUser, setUser, signin, signup, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

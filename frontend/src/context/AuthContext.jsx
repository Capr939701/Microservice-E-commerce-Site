import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  api,
  decodeJwtPayload,
  getStoredToken,
  isTokenExpired,
  setStoredToken,
  setUnauthorizedHandler,
} from "../api/client";

const AuthContext = createContext(null);

function userFromToken(token) {
  const claims = decodeJwtPayload(token);
  if (!claims || isTokenExpired(claims)) {
    return null;
  }
  return {
    id: claims.sub ? Number(claims.sub) : null,
    email: claims.email || "",
    role: claims.role || "user",
  };
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    const existing = getStoredToken();
    return userFromToken(existing) ? existing : null;
  });

  const user = useMemo(() => userFromToken(token), [token]);

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const login = useCallback(async (email, password) => {
    const data = await api.login(email, password);
    setStoredToken(data.access_token);
    setToken(data.access_token);
    return data;
  }, []);

  const register = useCallback(
    async (email, password) => {
      await api.register(email, password);
      return login(email, password);
    },
    [login]
  );

  const value = useMemo(
    () => ({
      token,
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
    }),
    [token, user, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

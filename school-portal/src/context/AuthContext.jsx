import { createContext, useContext, useEffect, useState } from "react";
import { request, sendJson } from "../lib/api.js";
 
const AuthContext = createContext(null);
 
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true while we ask "who am I?"
 
  // When the app starts: does the browser already hold a valid session cookie?
  useEffect(() => {
    let cancelled = false;
 
    async function check() {
      try {
        const data = await request("/api/auth/me");
        if (!cancelled) setUser(data.user);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
 
    check();
    return () => {
      cancelled = true;
    };
  }, []);
 
  // If any request finds that the session has ended, sign out on screen too
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener("session-expired", onExpired);
    return () => window.removeEventListener("session-expired", onExpired);
  }, []);
 
  // The school code says WHICH school's accounts to look in
async function login(school, email, password) {
  const data = await request("/api/auth/login", sendJson("POST", { school, email, password }));
  setUser(data.user);
}
 
  async function logout() {
    try {
      await request("/api/auth/logout", { method: "POST" });
    } catch {
      // Already signed out on the server. Nothing more to do.
    } finally {
      setUser(null);
    }
  }
 
  async function changePassword(currentPassword, newPassword) {
    const data = await request(
      "/api/auth/change-password",
      sendJson("POST", { currentPassword, newPassword })
    );
    setUser(data.user);
  }
 
  return (
    <AuthContext.Provider value={{ user, loading, login, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}
 
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
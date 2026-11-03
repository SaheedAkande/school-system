import { createContext, useContext } from "react";
import { useLocalStorage } from "../hooks/useLocalStorage.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useLocalStorage("school-demo-user", null);

  // DEMO ONLY: anyone can pick any role. Real sign-in comes in Volume 6.
  function login(name, role) {
    const studentId = role === "parent" || role === "student" ? "s1" : null;
    setUser({ name: name.trim(), role, studentId });
  }

  function logout() {
    setUser(null);
  }

  return (
<AuthContext.Provider value={{ user, login, logout }}>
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

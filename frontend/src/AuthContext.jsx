import { createContext, useContext, useMemo, useState } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem("event-ticket-session");
      return saved ? JSON.parse(saved) : null;
    } catch {
      localStorage.removeItem("event-ticket-session");
      return null;
    }
  });

  function signIn(nextSession) {
    setSession(nextSession);
    localStorage.setItem("event-ticket-session", JSON.stringify(nextSession));
  }

  function signOut() {
    setSession(null);
    localStorage.removeItem("event-ticket-session");
  }

  const value = useMemo(
    () => ({ session, signIn, signOut }),
    [session],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}

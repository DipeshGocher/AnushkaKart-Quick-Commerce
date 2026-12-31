import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { sellerApi } from "../api/sellerApi";
import { subscribeLive } from "../live/live";
import { clearApiCache } from "../api/dedupe";
import { setUnauthorizedHandler } from "../api/client";
import { removePush } from "../push/pushClient";
import { loadToken, setToken, subscribeToken, getToken } from "./tokenStore";

const AuthContext = createContext(undefined);

export function AuthProvider({ children }) {
  const [ready, setReady] = useState(false); // stored token has been read
  const [token, setTokenState] = useState(null);
  const [user, setUser] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    loadToken().then((t) => {
      if (!alive) return;
      setTokenState(t);
      setReady(true);
    });
    const unsub = subscribeToken((t) => setTokenState(t));
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const logout = useCallback(async (options) => {
    // Stop push for this device while the login is still valid. Not when the session already expired (that call would fail).
    if (!(options && options.expired === true)) await removePush();
    await setToken(null);
    clearApiCache();
    setUser(null);
  }, []);

  // A token that is really expired ends the session (see api/client.js).
  useEffect(() => {
    setUnauthorizedHandler(() => logout({ expired: true }));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Fetch the profile when there is a token. A failed fetch never logs the user out.
  useEffect(() => {
    if (!token) {
      setUser(null);
      return undefined;
    }
    let alive = true;
    setProfileLoading(true);
    sellerApi
      .getProfile()
      .then((res) => {
        const fetched = res?.data?.result;
        if (alive && fetched) setUser((prev) => ({ ...(prev || {}), ...fetched }));
      })
      .catch(() => {})
      .finally(() => alive && setProfileLoading(false));
    return () => {
      alive = false;
    };
  }, [token]);

  // the admin approved, rejected or switched off this seller: the profile is read again
  useEffect(() => {
    if (!token) return undefined;
    return subscribeLive((topics) => {
      if (!topics.includes("activity") && !topics.includes("catalog")) return;
      sellerApi
        .getProfile()
        .then((res) => {
          const fetched = res?.data?.result;
          if (!fetched) return;
          setUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...fetched };
            return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
          });
        })
        .catch(() => {});
    });
  }, [token]);

  const login = useCallback(async ({ token: nextToken, seller }) => {
    if (!nextToken) return;
    clearApiCache();
    await setToken(nextToken);
    setUser(seller ? { ...seller, role: "seller" } : null);
  }, []);

  const value = useMemo(
    () => ({ ready, token, user, setUser, isAuthenticated: !!token, profileLoading, login, logout, getToken }),
    [ready, token, user, profileLoading, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

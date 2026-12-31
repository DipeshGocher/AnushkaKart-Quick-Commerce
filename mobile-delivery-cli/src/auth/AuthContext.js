import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { deliveryApi } from "../api/deliveryApi";
import { subscribeLive } from "../live/live";
import { clearApiCache } from "../api/dedupe";
import { setUnauthorizedHandler } from "../api/client";
import { removePush } from "../push/pushClient";
import { loadToken, setToken, subscribeToken, getToken } from "./tokenStore";

const AuthContext = createContext(undefined);

// avatar and profileImage mean the same thing (web AuthContext keeps both in step)
function mergeUser(prev, fetched) {
  const next = { ...(prev || {}), ...fetched };
  if (!fetched.avatar && !fetched.profileImage) {
    next.avatar = prev?.avatar || next.avatar;
    next.profileImage = prev?.profileImage || next.profileImage;
  }
  if (next.avatar && !next.profileImage) next.profileImage = next.avatar;
  if (next.profileImage && !next.avatar) next.avatar = next.profileImage;
  return next;
}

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
    deliveryApi
      .getProfile()
      .then((res) => {
        const fetched = res?.data?.result;
        if (alive && fetched) setUser((prev) => mergeUser(prev, fetched));
      })
      .catch(() => {})
      .finally(() => alive && setProfileLoading(false));
    return () => {
      alive = false;
    };
  }, [token]);

  // the admin approved, blocked or paid this rider: the profile is read again
  useEffect(() => {
    if (!token) return undefined;
    return subscribeLive((topics) => {
      if (!topics.includes("activity") && !topics.includes("catalog")) return;
      deliveryApi
        .getProfile()
        .then((res) => {
          const fetched = res?.data?.result;
          if (!fetched) return;
          setUser((prev) => {
            if (!prev) return prev;
            const next = mergeUser(prev, fetched);
            return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
          });
        })
        .catch(() => {});
    });
  }, [token]);

  const login = useCallback(async ({ token: nextToken, delivery }) => {
    if (!nextToken) return;
    clearApiCache();
    await setToken(nextToken);
    setUser(delivery ? mergeUser(null, { ...delivery, role: "delivery" }) : null);
  }, []);

  // Change some fields of the signed-in partner without a request (web: updateUser).
  const updateUser = useCallback((fields) => setUser((prev) => (prev ? mergeUser(prev, fields) : prev)), []);

  // Read the profile again from the server (web: refreshUser).
  const refreshUser = useCallback(async () => {
    try {
      const res = await deliveryApi.getProfile();
      const fetched = res?.data?.result;
      if (fetched) setUser((prev) => mergeUser(prev, fetched));
      return fetched || null;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({ ready, token, user, setUser, updateUser, refreshUser, isAuthenticated: !!token, profileLoading, login, logout, getToken }),
    [ready, token, user, profileLoading, login, logout, updateUser, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

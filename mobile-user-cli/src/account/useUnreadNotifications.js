import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "../navigation/router";
import { customerApi } from "../api/customerApi";
import { useAuth } from "../auth/AuthContext";
import { subscribeLive } from "../live/live";

// Number of unread notifications for the bell on the home header (web: MainLocationHeader).
// Refreshed when the screen comes back into view (e.g. after reading the list), when the app returns from the
// background, and every 30 seconds while the screen is open, so a new support reply shows up without a restart.
export default function useUnreadNotifications() {
  const { isAuthenticated } = useAuth();
  const [count, setCount] = useState(0);
  const focused = useRef(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!isAuthenticated) {
      setCount(0);
      return;
    }
    try {
      const res = await customerApi.getNotifications({ unreadOnly: true, limit: 1 });
      const d = res?.data;
      const n = d?.result?.unreadCount ?? d?.data?.unreadCount ?? 0;
      if (alive.current) setCount(Number(n) || 0);
    } catch {
      // keep the last number; the bell just does not change
    }
  }, [isAuthenticated]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      load();
      const timer = setInterval(load, 30000);
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active" && focused.current) load();
      });
      const unsubscribe = subscribeLive((topics) => topics.includes("activity") && load());
      return () => {
        unsubscribe();
        focused.current = false;
        clearInterval(timer);
        sub.remove();
      };
    }, [load]),
  );

  return count;
}

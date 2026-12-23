import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "../navigation/router";

// Calls onRefresh when the customer comes back to this screen (from another screen, or from another app) after
// `minGapMs`, so a product / category the admin or a seller deleted or changed disappears / updates without
// pulling down to refresh. The first call is skipped (the screen has just loaded).
export default function useRefreshOnReturn(onRefresh, minGapMs = 20000) {
  const last = useRef(Date.now());
  const cb = useRef(onRefresh);
  cb.current = onRefresh;
  const maybe = useCallback(() => {
    if (Date.now() - last.current < minGapMs) return;
    last.current = Date.now();
    cb.current();
  }, [minGapMs]);
  useFocusEffect(
    useCallback(() => {
      maybe();
    }, [maybe]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") maybe();
    });
    return () => sub.remove();
  }, [maybe]);
}

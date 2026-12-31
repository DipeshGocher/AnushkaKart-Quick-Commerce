import { useCallback, useEffect, useRef } from "react";
import { useFocusEffect } from "../navigation/router";
import { subscribeLive } from "./live";

export const SHOP_TOPICS = ["catalog", "content"];

// Calls `reload` when what this screen shows is out of date: an admin or a seller saved something, the app
// came back from the background, or the screen is opened again after a while. `reload` must be quiet: no
// spinner, no emptied list, the customer stays where they are.
export default function useLiveRefresh(reload, { topics = SHOP_TOPICS, staleMs = 30000 } = {}) {
  const callback = useRef(reload);
  callback.current = reload;
  const wanted = useRef(topics);
  wanted.current = topics;
  const focused = useRef(false);
  const outdated = useRef(false);
  const loadedAt = useRef(Date.now());

  const run = useCallback(() => {
    outdated.current = false;
    loadedAt.current = Date.now();
    callback.current();
  }, []);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (outdated.current || Date.now() - loadedAt.current >= staleMs) run();
      return () => {
        focused.current = false;
      };
    }, [run, staleMs]),
  );

  useEffect(
    () =>
      subscribeLive((changed) => {
        if (!changed.some((t) => wanted.current.includes(t))) return;
        if (focused.current) run();
        else outdated.current = true;
      }),
    [run],
  );
}

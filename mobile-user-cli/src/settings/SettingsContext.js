import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { getWithDedupe } from "../api/dedupe";
import { subscribeLive } from "../live/live";

// Public store settings (/settings): delivery badge text/colour, banners, footer text, fees...
const SettingsContext = createContext({ settings: {}, loading: true });

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    getWithDedupe("/settings", {}, { ttl: 60 * 1000 })
      .then((res) => {
        if (alive) setSettings(res?.data?.result || res?.data || {});
      })
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    // the admin changed a setting or a banner: read it again, quietly
    const unsubscribe = subscribeLive((topics) => {
      if (!topics.includes("content")) return;
      getWithDedupe("/settings", {}, { ttl: 60 * 1000 })
        .then((res) => {
          if (alive) setSettings(res?.data?.result || res?.data || {});
        })
        .catch(() => {});
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const value = useMemo(() => ({ settings, loading }), [settings, loading]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);

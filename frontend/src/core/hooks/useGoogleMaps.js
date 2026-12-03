import { useEffect, useState } from "react";
import { loadGoogleMaps } from "@/core/services/googleMapsLoader";

const LOAD_TIMEOUT_MS = 20000;

const alreadyReady = () => typeof window !== "undefined" && Boolean(window.google?.maps?.places);

/**
 * Google Maps for a screen: { isLoaded, loadError }, the same shape as useJsApiLoader.
 *
 * Every screen of the app loads Google Maps through the ONE shared loader (core/services/googleMapsLoader.js), so a
 * map opened after another screen already loaded Google Maps (a different role, the pincode search, the address
 * picker...) simply reuses it. Before this, several loaders with different ids and libraries fought over the
 * same page, and the map stayed on its spinner. If it takes too long an error is given instead of a spinner.
 */
export default function useGoogleMaps() {
  const [state, setState] = useState(() => ({ isLoaded: alreadyReady(), loadError: null }));

  useEffect(() => {
    if (state.isLoaded) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      if (alive) setState({ isLoaded: false, loadError: new Error("Google Maps took too long to load") });
    }, LOAD_TIMEOUT_MS);

    loadGoogleMaps(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "")
      .then(() => {
        if (!alive) return;
        clearTimeout(timer);
        setState(alreadyReady() ? { isLoaded: true, loadError: null } : { isLoaded: false, loadError: new Error("Google Maps places library is not available") });
      })
      .catch((error) => {
        if (!alive) return;
        clearTimeout(timer);
        setState({ isLoaded: false, loadError: error });
      });

    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return state;
}

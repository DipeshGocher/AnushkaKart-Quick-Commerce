import { useEffect, useRef, useState } from "react";
import { customerApi } from "../api/customerApi";

// Address suggestions. The web asks Google Places straight from the browser; the app asks the server
// (GET /maps/autocomplete, /maps/place) so no Google key is stored in the app. If the server cannot suggest
// (not deployed / Google error), one result is made from the typed text with the geocoder - same fallback the web has.
export function usePlaceSearch({ query, enabled, minLength = 2, debounceMs = 350, location, geocodeOnly = false, max = 8 }) {
  const [predictions, setPredictions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const cache = useRef(new Map());

  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);

  useEffect(() => {
    if (!enabled) return undefined;
    const q = String(query || "").trim();
    if (q.length < minLength) {
      seq.current += 1;
      setPredictions([]);
      setSearching(false);
      setError("");
      return undefined;
    }
    const key = q.toLowerCase();
    const cached = cache.current.get(key);
    if (cached && cached.expires > Date.now()) {
      setPredictions(cached.list);
      setSearching(false);
      setError("");
      return undefined;
    }
    const timer = setTimeout(async () => {
      const mine = ++seq.current;
      setSearching(true);
      setError("");
      let list = null;
      try {
        const params = { input: q };
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          params.lat = lat;
          params.lng = lng;
        }
        if (geocodeOnly) params.types = "geocode";
        const res = await customerApi.autocompletePlaces(params);
        list = (res.data?.result?.predictions || []).slice(0, max);
      } catch {
        list = null;
      }
      if (mine !== seq.current) return;
      if (list === null) {
        // fallback: one result from the typed text
        try {
          const res = await customerApi.geocodeAddress(q);
          const loc = res.data?.result?.location;
          if (mine !== seq.current) return;
          if (loc && typeof loc.lat === "number") {
            list = [
              {
                place_id: res.data?.result?.placeId || `fallback-${Date.now()}`,
                description: res.data?.result?.formattedAddress || q,
                structured_formatting: { main_text: q, secondary_text: res.data?.result?.formattedAddress || "" },
                _fallbackLocation: loc,
              },
            ];
          } else {
            list = [];
          }
        } catch {
          if (mine !== seq.current) return;
          list = [];
          setError("Search is temporarily unavailable");
        }
      }
      cache.current.set(key, { list, expires: Date.now() + 3 * 60 * 1000 });
      setPredictions(list);
      setSearching(false);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [query, enabled, minLength, debounceMs, lat, lng, geocodeOnly, max]);

  const reset = () => {
    seq.current += 1;
    setPredictions([]);
    setSearching(false);
    setError("");
  };
  return { predictions, searching, error, reset };
}

/** Coordinates + city / state / pincode / area of a tapped suggestion. */
export async function resolvePlace(prediction) {
  let lat = null;
  let lng = null;
  let city = "";
  let state = "";
  let pincode = "";
  let area = "";
  let formatted = prediction.description || "";

  if (prediction._fallbackLocation) {
    lat = prediction._fallbackLocation.lat;
    lng = prediction._fallbackLocation.lng;
    area = prediction.structured_formatting?.main_text || prediction.description;
  } else if (prediction.place_id) {
    const res = await customerApi.getPlaceDetails(prediction.place_id);
    const d = res.data?.result;
    if (d) {
      lat = d.lat;
      lng = d.lng;
      city = d.city || "";
      state = d.state || "";
      pincode = d.pincode || "";
      area = d.area || prediction.structured_formatting?.main_text || "";
      formatted = d.formattedAddress || formatted;
    }
  }
  // city / state / pincode for a fallback result: ask the reverse geocoder
  if (lat != null && lng != null && (!city || !state || !pincode)) {
    try {
      const r = await customerApi.reverseGeocode({ lat, lng });
      const data = r?.data?.result || r?.data;
      if (data) {
        city = city || data.city || "";
        state = state || data.state || "";
        pincode = pincode || data.pincode || "";
      }
    } catch {
      // keep what we have
    }
  }
  if (!pincode) {
    const m = formatted.match(/\b\d{6}\b/) || String(prediction.description || "").match(/\b\d{6}\b/);
    if (m) pincode = m[0];
  }
  return { lat, lng, city, state, pincode, area, formatted };
}

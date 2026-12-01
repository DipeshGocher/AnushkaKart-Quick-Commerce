import React, { useCallback, useEffect, useRef, useState } from "react";
import { Search, MapPin, Loader2 } from "lucide-react";
import { loadGoogleMaps } from "@/core/services/googleMapsLoader";
import { extractPincodeFields } from "../../utils/pincodePlace";

/**
 * "Search area / address (shortcut, optional)" box for the local delivery pincode form.
 * The admin types a place, picks it from Google's list, and `onResolved` receives the pincode, area, city and
 * state to fill in. Same Google Places lookup the customer's address search uses.
 */
const PlaceSearchBox = ({ onResolved }) => {
  const [query, setQuery] = useState("");
  const [predictions, setPredictions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const serviceRef = useRef(null);
  const geocoderRef = useRef(null);
  const tokenRef = useRef(null);
  const latestRef = useRef(0);
  const justPickedRef = useRef(false);

  const init = useCallback(async () => {
    if (serviceRef.current && geocoderRef.current) return true;
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setError("Google Maps key is missing. Type the pincode by hand.");
      return false;
    }
    try {
      await loadGoogleMaps(apiKey);
      if (!window.google?.maps?.places) {
        setError("Google search is not available. Type the pincode by hand.");
        return false;
      }
      serviceRef.current = new window.google.maps.places.AutocompleteService();
      geocoderRef.current = new window.google.maps.Geocoder();
      return true;
    } catch (e) {
      setError(e?.message || "Could not load Google search. Type the pincode by hand.");
      return false;
    }
  }, []);

  useEffect(() => {
    if (justPickedRef.current) {
      justPickedRef.current = false;
      return undefined;
    }
    const text = query.trim();
    if (text.length < 2) {
      setPredictions([]);
      setSearching(false);
      return undefined;
    }
    const timer = setTimeout(async () => {
      if (!(await init())) return;
      const requestId = ++latestRef.current;
      setSearching(true);
      setError("");
      if (!tokenRef.current && window.google.maps.places.AutocompleteSessionToken) {
        tokenRef.current = new window.google.maps.places.AutocompleteSessionToken();
      }
      serviceRef.current.getPlacePredictions(
        { input: text, componentRestrictions: { country: "in" }, sessionToken: tokenRef.current },
        (results, status) => {
          if (requestId !== latestRef.current) return;
          setSearching(false);
          if (status === window.google.maps.places.PlacesServiceStatus.OK && Array.isArray(results)) {
            setPredictions(results.slice(0, 6));
            setOpen(true);
          } else {
            setPredictions([]);
            if (status !== window.google.maps.places.PlacesServiceStatus.ZERO_RESULTS) {
              setError("Google search failed. Type the pincode by hand.");
            }
          }
        },
      );
    }, 350);
    return () => clearTimeout(timer);
  }, [query, init]);

  const pick = async (prediction) => {
    setResolving(true);
    setError("");
    setOpen(false);
    justPickedRef.current = true;
    setQuery(prediction.description || "");
    setPredictions([]);
    try {
      const result = await new Promise((resolve) => {
        geocoderRef.current.geocode({ placeId: prediction.place_id }, (res, status) =>
          resolve(status === "OK" && Array.isArray(res) && res[0] ? res[0] : null),
        );
      });
      tokenRef.current = null; // a new session for the next search
      if (!result) {
        setError("Could not read that place. Pick another one or type the details by hand.");
        return;
      }
      onResolved(
        extractPincodeFields(result, {
          mainText: prediction.structured_formatting?.main_text || "",
          description: prediction.description || "",
        }),
      );
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="relative">
      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
        Search area / address (shortcut, optional)
      </label>
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => predictions.length > 0 && setOpen(true)}
          placeholder="Type a place, e.g. Mauranipur market"
          className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          autoComplete="off"
        />
        {(searching || resolving) && (
          <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 animate-spin" />
        )}
      </div>
      {open && predictions.length > 0 && (
        <ul className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-64 overflow-y-auto">
          {predictions.map((p) => (
            <li key={p.place_id}>
              <button
                type="button"
                onClick={() => pick(p)}
                className="w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-slate-50 transition"
              >
                <MapPin className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800 truncate">
                    {p.structured_formatting?.main_text || p.description}
                  </span>
                  <span className="block text-xs text-slate-500 truncate">
                    {p.structured_formatting?.secondary_text || ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-amber-700 mt-1.5">{error}</p>}
      <p className="text-xs text-slate-400 mt-1.5">
        Not sure of the pincode? Type the area and pick it from the list: the pincode, area, city and state fill in by themselves. You can still change them.
      </p>
    </div>
  );
};

export default PlaceSearchBox;

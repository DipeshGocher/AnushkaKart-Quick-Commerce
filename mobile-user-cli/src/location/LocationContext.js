import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ExpoLocation from "../native/location";
import { customerApi } from "../api/customerApi";
import { useAuth } from "../auth/AuthContext";

// Native port of customer/context/LocationContext.jsx.
// Differences: GPS comes from expo-location (the web used the browser / Flutter bridge) and the address name comes
// from the backend reverse-geocode first, then the phone's own geocoder (the web fell back to Google JS / BigDataCloud).
const STORAGE_KEY = "location_v2"; // same key as the web app
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

const DEFAULT_ADDRESS = "214, Rajshri Palace Colony, Pipliyahana, Indore, Madhya Pradesh 452018, India";
const DEFAULT_LOCATION = {
  name: DEFAULT_ADDRESS,
  address: DEFAULT_ADDRESS,
  formattedAddress: DEFAULT_ADDRESS,
  fullAddress: DEFAULT_ADDRESS,
  time: "20-35 mins",
  city: "Indore",
  state: "Madhya Pradesh",
  pincode: "452018",
  latitude: 22.711140989838025,
  longitude: 75.9001552518043,
  type: "Home",
};

const LocationContext = createContext(undefined);
const isRawCoordName = (text) => Boolean(text) && /^Lat\s*[-+]?\d/i.test(text);

export function LocationProvider({ children }) {
  const { token } = useAuth();
  const [currentLocation, setCurrentLocation] = useState(DEFAULT_LOCATION);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [isLocationReady, setIsLocationReady] = useState(false);
  const [locationError, setLocationError] = useState(null);
  const currentRef = useRef(DEFAULT_LOCATION);
  currentRef.current = currentLocation;

  // Update the current location. By default this does NOT change the saved addresses.
  const updateLocation = useCallback((newLoc, { persist = true, updateSavedHome = false } = {}) => {
    if (!newLoc) return;
    setIsLocationReady(true);
    setCurrentLocation((prev) => {
      const addressText = newLoc.address || newLoc.formattedAddress || newLoc.fullAddress || newLoc.name || prev.address || prev.formattedAddress || prev.name || "";
      const addressChanged =
        (newLoc.name !== undefined && newLoc.name !== prev.name) ||
        (newLoc.address !== undefined && newLoc.address !== prev.address) ||
        (newLoc.pincode !== undefined && newLoc.pincode !== prev.pincode) ||
        (newLoc.addressId !== undefined && newLoc.addressId !== prev.addressId);
      const merged = {
        ...prev,
        ...(addressChanged ? { addressId: null, latitude: null, longitude: null } : {}),
        ...newLoc,
        name: addressText,
        address: addressText,
        formattedAddress: addressText,
        fullAddress: addressText,
        type: newLoc.type || newLoc.label || prev.type || "Home",
        receiverName: newLoc.receiverName || newLoc.nameUser || prev.receiverName,
        phone: newLoc.phone || newLoc.receiverPhone || prev.phone,
        landmark: newLoc.landmark !== undefined ? newLoc.landmark : prev.landmark || "",
      };
      if (persist) {
        const payload = {
          address: merged.address,
          name: merged.name,
          formattedAddress: merged.formattedAddress,
          city: merged.city,
          state: merged.state,
          pincode: merged.pincode,
          latitude: merged.latitude,
          longitude: merged.longitude,
          addressId: merged.addressId,
          time: merged.time,
          receiverName: merged.receiverName,
          phone: merged.phone,
          type: merged.type,
          landmark: merged.landmark,
        };
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), data: payload })).catch(() => {});
      }
      return merged;
    });
    if (updateSavedHome && (newLoc?.name || newLoc?.address)) {
      const addrStr = newLoc.address || newLoc.name;
      setSavedAddresses((prev) => prev.map((addr) => (addr.label === "Home" ? { ...addr, address: addrStr } : addr)));
    }
  }, []);

  const addAddress = useCallback((newAddress) => {
    setSavedAddresses((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        label: newAddress.label || "Other",
        address: newAddress.address || newAddress.fullAddress,
        city: newAddress.city,
        state: newAddress.state,
        pincode: newAddress.pincode,
        landmark: newAddress.landmark,
        location: newAddress.location,
        placeId: newAddress.placeId,
        name: newAddress.receiverName || newAddress.name,
        phone: newAddress.receiverPhone || newAddress.phone || "N/A",
        isCurrent: false,
      },
    ]);
  }, []);

  // Resolve the location once from the phone GPS. Asks for the permission on first use (foreground only).
  const refreshLocation = useCallback(async () => {
    setIsFetchingLocation(true);
    setLocationError(null);
    const cur = currentRef.current;
    const fallbackFromCoords = (latitude, longitude) => {
      const existingCity = cur?.city || "Indore";
      const hasValidName = cur?.name && !isRawCoordName(cur.name);
      return {
        name: hasValidName ? cur.name : `Near ${existingCity}`,
        time: "20-35 mins",
        city: existingCity,
        state: cur?.state || "Madhya Pradesh",
        pincode: cur?.pincode || "452018",
        latitude,
        longitude,
      };
    };
    try {
      const perm = await ExpoLocation.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        const message = perm.canAskAgain === false ? "Location permission is off. Turn it on in phone Settings." : "Location permission denied";
        setLocationError(message);
        return { ok: false, error: message };
      }
      const pos = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.High });
      const latitude = pos.coords.latitude;
      const longitude = pos.coords.longitude;
      let resolved = null;
      // 1. backend reverse geocode (server key + cache)
      try {
        const res = await customerApi.reverseGeocode({ lat: latitude, lng: longitude });
        const data = res?.data?.result || res?.data;
        if (data && (data.friendlyName || data.formattedAddress)) {
          resolved = {
            name: data.friendlyName || data.formattedAddress,
            time: "20-35 mins",
            city: data.city || "Indore",
            state: data.state || "Madhya Pradesh",
            pincode: data.pincode || "452018",
            latitude: Number(latitude),
            longitude: Number(longitude),
          };
        }
      } catch {
        // try the phone geocoder next
      }
      // 2. the phone's own geocoder
      if (!resolved) {
        try {
          const [a] = await ExpoLocation.reverseGeocodeAsync({ latitude, longitude });
          if (a) {
            const parts = [a.name && a.name !== a.street ? a.name : null, a.street, a.district || a.subregion, a.city].filter(Boolean);
            const friendly = [...new Set(parts)].join(", ") || a.formattedAddress || "Current Location";
            resolved = {
              name: friendly,
              time: "20-35 mins",
              city: a.city || a.subregion || "Indore",
              state: a.region || "Madhya Pradesh",
              pincode: a.postalCode || "452018",
              latitude: Number(latitude),
              longitude: Number(longitude),
            };
          }
        } catch {
          // fall through to the safe fallback
        }
      }
      // 3. safe fallback that never shows lat/lng numbers
      if (!resolved) resolved = fallbackFromCoords(latitude, longitude);
      updateLocation(resolved, { persist: true, updateSavedHome: false });
      return { ok: true, location: resolved };
    } catch (err) {
      const message = err?.message || "Location permission denied";
      setLocationError(message);
      return { ok: false, error: message };
    } finally {
      setIsFetchingLocation(false);
    }
  }, [updateLocation]);

  const refreshAddresses = useCallback(async () => {
    if (!token) return; // not logged in: getProfile would be refused
    try {
      const { data } = await customerApi.getProfile();
      const profile = data?.result ?? data?.data ?? data;
      const raw = Array.isArray(profile?.addresses) ? profile.addresses : [];
      setSavedAddresses(
        raw.map((addr, idx) => ({
          id: addr._id ?? String(idx),
          label: (addr.label || "Home").charAt(0).toUpperCase() + (addr.label || "home").slice(1),
          address: addr.fullAddress || [addr.landmark, addr.city, addr.state, addr.pincode].filter(Boolean).join(", ") || "",
          city: addr.city || (addr.fullAddress?.toLowerCase().includes("mauranipur") ? "Jhansi" : undefined),
          state: addr.state || (addr.fullAddress?.toLowerCase().includes("mauranipur") ? "Uttar Pradesh" : undefined),
          pincode: addr.pincode || (addr.fullAddress?.toLowerCase().includes("mauranipur") ? "284204" : undefined),
          landmark: addr.landmark,
          name: addr.receiverName || profile?.name || "",
          location:
            addr?.location && typeof addr.location.lat === "number" && typeof addr.location.lng === "number" && Number.isFinite(addr.location.lat) && Number.isFinite(addr.location.lng)
              ? { lat: addr.location.lat, lng: addr.location.lng }
              : null,
          placeId: typeof addr?.placeId === "string" ? addr.placeId : null,
          phone: addr.receiverPhone || profile?.phone || "",
          isCurrent: idx === 0,
        })),
      );
    } catch {
      // keep the addresses already in memory
    }
  }, [token]);

  // Saved addresses come from the profile of the logged in customer; cleared on logout.
  useEffect(() => {
    if (token) refreshAddresses();
    else setSavedAddresses([]);
  }, [token, refreshAddresses]);

  // Restore the saved address (valid for 30 days). No automatic GPS fetch: the permission is asked only when the
  // customer taps "Use current location".
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const stored = JSON.parse(raw);
        const savedAt = Number(stored?.savedAt || 0);
        const data = stored?.data || stored;
        const text = data?.address || data?.name || data?.formattedAddress;
        if (!text || isRawCoordName(text) || (savedAt && Date.now() - savedAt > TTL_MS)) return;
        setCurrentLocation({
          ...DEFAULT_LOCATION,
          ...data,
          name: text,
          address: text,
          formattedAddress: text,
          fullAddress: text,
          time: data.time && data.time !== "12-15 mins" ? data.time : DEFAULT_LOCATION.time,
          city: data.city || DEFAULT_LOCATION.city,
          state: data.state || DEFAULT_LOCATION.state,
          pincode: data.pincode || DEFAULT_LOCATION.pincode,
          latitude: data.latitude ?? DEFAULT_LOCATION.latitude,
          longitude: data.longitude ?? DEFAULT_LOCATION.longitude,
          type: data.type || "Home",
        });
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setIsLocationReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo(
    () => ({
      currentLocation,
      isLocationReady,
      ready: isLocationReady,
      savedAddresses,
      updateLocation,
      addAddress,
      refreshAddresses,
      isFetchingLocation,
      setIsFetchingLocation,
      locationError,
      refreshLocation,
    }),
    [currentLocation, isLocationReady, savedAddresses, updateLocation, addAddress, refreshAddresses, isFetchingLocation, locationError, refreshLocation],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useLocation must be used inside LocationProvider");
  return ctx;
}

/** Like useLocation, but returns null outside a LocationProvider instead of throwing. */
export const useOptionalLocation = () => useContext(LocationContext) ?? null;

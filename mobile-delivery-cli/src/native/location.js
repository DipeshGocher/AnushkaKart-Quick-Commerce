import { PermissionsAndroid, Platform } from "react-native";
import Geolocation from "@react-native-community/geolocation";

// Foreground GPS only (no background tracking). Permission is asked on first use.
Geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: "auto" });

export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5 };

const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
const asResult = (ok, canAskAgain = true) => ({ granted: ok, status: ok ? "granted" : "denied", canAskAgain });

export async function getForegroundPermissionsAsync() {
  if (Platform.OS !== "android") return asResult(true);
  return asResult(await PermissionsAndroid.check(FINE));
}

export async function requestForegroundPermissionsAsync() {
  if (Platform.OS !== "android") return asResult(true);
  const result = await PermissionsAndroid.request(FINE);
  return asResult(result === PermissionsAndroid.RESULTS.GRANTED, result !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
}

const fix = (pos) => ({ coords: pos.coords, timestamp: pos.timestamp });
const opts = (o = {}) => ({ enableHighAccuracy: (o.accuracy || Accuracy.High) >= Accuracy.High });

export function getCurrentPositionAsync(options = {}) {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      (pos) => resolve(fix(pos)),
      (err) => reject(new Error(err?.message || "Could not get your location")),
      { ...opts(options), timeout: 20000, maximumAge: 10000 },
    );
  });
}

// The last position the phone already knows (no new GPS fix): null when it has none or it is older than maxAge.
export function getLastKnownPositionAsync({ maxAge = 120000 } = {}) {
  return new Promise((resolve) => {
    Geolocation.getCurrentPosition(
      (pos) => resolve(fix(pos)),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 1500, maximumAge: maxAge },
    );
  });
}

// Live position updates while the app is open. Returns { remove() } like the old API.
export async function watchPositionAsync(options = {}, callback) {
  const id = Geolocation.watchPosition(
    (pos) => callback(fix(pos)),
    () => {},
    { ...opts(options), interval: options.timeInterval || 5000, fastestInterval: 2000, distanceFilter: options.distanceInterval || 0 },
  );
  return { remove: () => Geolocation.clearWatch(id) };
}

// The phone's own geocoder is not available without a native module; callers use the backend first.
export async function reverseGeocodeAsync() {
  return [];
}

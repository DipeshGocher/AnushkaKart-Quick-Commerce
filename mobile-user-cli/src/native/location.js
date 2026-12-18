import { Linking, PermissionsAndroid, Platform } from "react-native";
import Geolocation from "@react-native-community/geolocation";

// Foreground GPS only. Permission is asked on first use (when the customer taps "use my location").
Geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: "android" });

export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5 };

export const LOCATION_OFF_MESSAGE = "Could not get your location. Please turn on Location (GPS) in your phone settings and try again.";

// Both fine (GPS) and coarse (approximate) are asked together. Android 12+ lets the customer choose "Approximate" only;
// that is enough for us (the address is confirmed on the map / typed by the customer anyway).
export async function requestForegroundPermissionsAsync() {
  if (Platform.OS !== "android") return { status: "granted", canAskAgain: true };
  const P = PermissionsAndroid.PERMISSIONS;
  const result = await PermissionsAndroid.requestMultiple([P.ACCESS_FINE_LOCATION, P.ACCESS_COARSE_LOCATION]);
  const fine = result[P.ACCESS_FINE_LOCATION];
  const coarse = result[P.ACCESS_COARSE_LOCATION];
  const granted = fine === PermissionsAndroid.RESULTS.GRANTED || coarse === PermissionsAndroid.RESULTS.GRANTED;
  return {
    status: granted ? "granted" : "denied",
    canAskAgain: !(fine === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN && coarse === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN),
  };
}

// Opens the phone's Location settings page (used when GPS is switched off).
export function openLocationSettings() {
  if (Platform.OS !== "android") return Linking.openSettings();
  return Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS").catch(() => Linking.openSettings());
}

function once(provider, options) {
  return new Promise((resolve, reject) => {
    Geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: provider });
    Geolocation.getCurrentPosition(
      (pos) => resolve({ coords: pos.coords, timestamp: pos.timestamp }),
      (err) => reject(err || new Error("unavailable")),
      options,
    );
  });
}

// Tries GPS first, then the network (approximate) position, then Google's fused provider, so a weak GPS signal
// indoors or an "approximate only" permission still gives a position.
export async function getCurrentPositionAsync(options = {}) {
  const high = (options.accuracy || 4) >= 4;
  const attempts = [
    ["android", { enableHighAccuracy: high, timeout: 12000, maximumAge: 30000 }],
    ["android", { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }],
    ["playServices", { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }],
  ];
  let lastErr = null;
  for (const [provider, opts] of attempts) {
    try {
      return await once(provider, opts);
    } catch (err) {
      lastErr = err;
      if (err?.code === 1) break; // permission refused: nothing else to try
    }
  }
  Geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: "android" });
  if (lastErr?.code === 1) throw new Error("Location permission denied");
  throw new Error(LOCATION_OFF_MESSAGE);
}

// The phone's own geocoder is not available without a native module. The app asks the backend first
// (/maps reverse geocode); this fallback just returns nothing and the caller keeps its default address.
export async function reverseGeocodeAsync() {
  return [];
}

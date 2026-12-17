import { PermissionsAndroid, Platform } from "react-native";
import Geolocation from "@react-native-community/geolocation";

// Foreground GPS only. Permission is asked on first use (when the customer taps "use my location").
Geolocation.setRNConfiguration({ skipPermissionRequests: true, locationProvider: "auto" });

export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5 };

export async function requestForegroundPermissionsAsync() {
  if (Platform.OS !== "android") return { status: "granted", canAskAgain: true };
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  return {
    status: result === PermissionsAndroid.RESULTS.GRANTED ? "granted" : "denied",
    canAskAgain: result !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
  };
}

export function getCurrentPositionAsync(options = {}) {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      (pos) => resolve({ coords: pos.coords, timestamp: pos.timestamp }),
      (err) => reject(new Error(err?.message || "Could not get your location")),
      { enableHighAccuracy: (options.accuracy || 4) >= 4, timeout: 20000, maximumAge: 10000 },
    );
  });
}

// The phone's own geocoder is not available without a native module. The app asks the backend first
// (/maps reverse geocode); this fallback just returns nothing and the caller keeps its default address.
export async function reverseGeocodeAsync() {
  return [];
}

import * as Notifications from "../native/notifications";
import * as SecureStore from "../native/secureStore";
import { Platform } from "react-native";
import { sellerApi } from "../api/sellerApi";
import { ensureRingChannel } from "../native/orderRing";

// Native replacement for core/firebase/pushClient.js. The web app registers the Firebase token with
// platform "app" when it runs inside the old wrapper; this does the same with the real device token.
// Tokens are never logged.
const KEY = "push_fcm_token";
const CHANNEL_ID = "default";

// While the app is open, show the notification as a banner too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let registeredThisLaunch = false;

async function ensureChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Orders & offers",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#6666FF",
  });
  await ensureRingChannel();
}

async function sendToken(token) {
  // "seller-native" tells the server this app can show the ringing new-order alert.
  await sellerApi.registerPushToken({ token, platform: "app", device: `seller-native Android ${Platform.Version}` });
  await SecureStore.setItemAsync(KEY, token).catch(() => {});
}

// Ask for permission (Android 13+ shows a prompt) and register this device. Safe to call again.
export async function registerPush({ force = false } = {}) {
  if (Platform.OS !== "android") return "";
  if (registeredThisLaunch && !force) return "";
  await ensureChannel();
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return "";
  const res = await Notifications.getDevicePushTokenAsync();
  const token = String(res?.data || "").trim();
  if (!token) return "";
  await sendToken(token);
  registeredThisLaunch = true;
  return token;
}

// The device token changed (Firebase rotates it now and then): register the new one.
export function listenForTokenChange() {
  const sub = Notifications.addPushTokenListener((t) => {
    const token = String(t?.data || "").trim();
    if (token) sendToken(token).catch(() => {});
  });
  return () => sub.remove();
}

// On sign-out: tell the server to stop sending to this device. Needs the login token, so call it before the
// session is cleared. Never blocks sign-out for long.
export async function removePush() {
  registeredThisLaunch = false;
  try {
    const token = await SecureStore.getItemAsync(KEY);
    if (!token) return;
    await Promise.race([sellerApi.removePushToken({ token }), new Promise((r) => setTimeout(r, 4000))]);
  } catch {
    // best effort
  } finally {
    SecureStore.deleteItemAsync(KEY).catch(() => {});
  }
}

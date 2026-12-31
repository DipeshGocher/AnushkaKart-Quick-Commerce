import { useEffect, useState } from "react";
import { PermissionsAndroid, Platform } from "react-native";
import { getMessaging, onMessage, getToken, onTokenRefresh, getInitialNotification, onNotificationOpenedApp } from "@react-native-firebase/messaging";
import notifee, { AndroidImportance as NotifeeImportance, EventType } from "@notifee/react-native";

// Push on Android: Firebase Cloud Messaging for the device token + delivery, Notifee to show a banner while the app is open.
// The small interface (permissions, channel, token, tap response) is what src/push/* already used.
export const DEFAULT_ACTION_IDENTIFIER = "default";
export const AndroidImportance = { HIGH: NotifeeImportance.HIGH, DEFAULT: NotifeeImportance.DEFAULT };

// Android keeps a channel's sound for good, so the loud order sound lives in a NEW channel id (the old "default" one stays unused).
// "order_alert" is the raw resource android/app/src/main/res/raw/order_alert.mp3.
let channelId = "order_alerts";
const ORDER_SOUND = "order_alert";

export async function setNotificationChannelAsync(id, { name, importance, vibrationPattern, lightColor, sound } = {}) {
  channelId = id;
  await notifee.createChannel({ id, name: name || id, importance, sound, bypassDnd: false, vibration: true, vibrationPattern: vibrationPattern?.length ? vibrationPattern.map((n) => Math.max(1, n)) : undefined, lightColor });
}

// While the app is open FCM does not draw a banner by itself: show one.
let foregroundOn = false;
export function setNotificationHandler(handler) {
  if (foregroundOn || !handler) return;
  foregroundOn = true;
  onMessage(getMessaging(), async (msg) => {
    const behaviour = await handler.handleNotification(msg).catch(() => ({ shouldShowBanner: true }));
    if (behaviour?.shouldShowBanner === false) return;
    await showBanner(msg);
  });
}

export async function showBanner(msg) {
  const title = msg?.notification?.title || msg?.data?.title;
  const body = msg?.notification?.body || msg?.data?.body || msg?.data?.message;
  if (!title && !body) return;
  // the channel may not exist yet when a message arrives before the first login (creating it again is harmless)
  await notifee.createChannel({ id: channelId, name: "Orders & offers", importance: NotifeeImportance.HIGH, sound: ORDER_SOUND, vibration: true });
  await notifee.displayNotification({
    id: msg?.messageId,
    title: title || undefined,
    body: body || undefined,
    data: msg?.data || {},
    android: { channelId, pressAction: { id: DEFAULT_ACTION_IDENTIFIER }, smallIcon: "ic_notification" },
  });
}

// Android 13+ asks for the notification permission; older Android has it already.
export async function getPermissionsAsync() {
  if (Platform.OS !== "android" || Platform.Version < 33) return { granted: true, canAskAgain: true };
  const ok = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return { granted: ok, canAskAgain: true };
}
export async function requestPermissionsAsync() {
  if (Platform.OS !== "android" || Platform.Version < 33) return { granted: true, canAskAgain: true };
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return { granted: r === PermissionsAndroid.RESULTS.GRANTED, canAskAgain: r !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN };
}

export async function getDevicePushTokenAsync() {
  return { data: await getToken(getMessaging()) };
}

export function addPushTokenListener(cb) {
  const off = onTokenRefresh(getMessaging(), (token) => cb({ data: token }));
  return { remove: off };
}

const fromRemote = (m) => ({
  actionIdentifier: DEFAULT_ACTION_IDENTIFIER,
  notification: { request: { identifier: m?.messageId || "", content: { data: m?.data || {} } } },
});

const fromLocal = (n) => ({
  actionIdentifier: DEFAULT_ACTION_IDENTIFIER,
  notification: { request: { identifier: n?.id || "", content: { data: n?.data || {} } } },
});

// A notification the app drew itself can be tapped when the app is in the background or closed.
// index.js passes that tap here.
let tappedAway = null;
const tapListeners = new Set();
export function handleBackgroundNotificationEvent({ type, detail } = {}) {
  if (type !== EventType.PRESS) return;
  const response = fromLocal(detail?.notification);
  if (tapListeners.size) tapListeners.forEach((fn) => fn(response));
  else tappedAway = response;
}

// The notification tapped last: from a closed app, from the background, or from a banner shown in the app.
export function useLastNotificationResponse() {
  const [last, setLast] = useState(null);
  useEffect(() => {
    let alive = true;
    getInitialNotification(getMessaging())
      .then((m) => alive && m && setLast(fromRemote(m)))
      .catch(() => {});
    const offOpened = onNotificationOpenedApp(getMessaging(), (m) => setLast(fromRemote(m)));
    const offFg = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS) setLast(fromLocal(detail.notification));
    });
    tapListeners.add(setLast);
    if (tappedAway) {
      setLast(tappedAway);
      tappedAway = null;
    }
    Promise.resolve(notifee.getInitialNotification())
      .then((first) => alive && first?.notification && setLast(fromLocal(first.notification)))
      .catch(() => {});
    return () => {
      alive = false;
      offOpened();
      offFg();
      tapListeners.delete(setLast);
    };
  }, []);
  return last;
}

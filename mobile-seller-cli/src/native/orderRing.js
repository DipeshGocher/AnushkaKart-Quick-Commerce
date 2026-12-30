import notifee, { AndroidImportance } from "@notifee/react-native";

// New order while the app is closed or in the background. The admin chooses (Settings) whether the voice line
// plays once, or repeats until the seller opens it (or the notification panel) or the answer window ends.
// The server sends a data-only push with alert = "new_order", ringMs = time left and loop = "1" | "0".

export const RING_CHANNEL_ID = "seller_new_order"; // a channel's sound cannot be changed later: new sound = new id
const SOUND = "new_order_voice"; // android/app/src/main/res/raw/new_order_voice.wav
const ID_PREFIX = "new-order-";

export const isOrderRing = (msg) => msg?.data?.alert === "new_order";

export function ensureRingChannel() {
  return notifee.createChannel({
    id: RING_CHANNEL_ID,
    name: "New order (voice)",
    importance: AndroidImportance.HIGH,
    sound: SOUND,
    vibration: true,
    vibrationPattern: [300, 500, 300, 500],
  });
}

export async function showOrderRing(msg) {
  const data = msg?.data || {};
  const total = Number(data.ringMs) || 0;
  if (total <= 0) return;
  // take off the time the push spent on the way; a phone with a wrong clock simply gets the full time
  const age = msg.sentTime ? Date.now() - msg.sentTime : 0;
  const left = age > 0 && age < total ? total - age : total;

  const loop = data.loop === "1";

  await ensureRingChannel();
  await notifee.displayNotification({
    id: `${ID_PREFIX}${data.orderId || msg.messageId}`,
    title: data.title || "New Order",
    body: data.body || "You have received a new order.",
    data,
    android: {
      channelId: RING_CHANNEL_ID,
      smallIcon: "ic_notification",
      pressAction: { id: "default" },
      sound: SOUND,
      loopSound: loop,
      // a repeating alert goes away with the answer window; a single one stays until it is read
      ...(loop ? { timeoutAfter: left } : {}),
      autoCancel: true,
    },
  });
}

export async function stopOrderRings() {
  const shown = await notifee.getDisplayedNotifications();
  await Promise.all(shown.filter((n) => String(n.id || "").startsWith(ID_PREFIX)).map((n) => notifee.cancelNotification(n.id)));
}

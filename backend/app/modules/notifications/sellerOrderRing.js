import { NOTIFICATION_EVENTS } from "./notification.constants.js";
import { DEFAULT_SELLER_TIMEOUT_MS } from "../../constants/orderWorkflow.js";
import Setting from "../../models/setting.js";

/**
 * The native seller app registers its device with this prefix. Only it gets the "ringing" push for a new
 * order: a data-only message that the app turns into a notification whose voice repeats until the seller
 * reacts or the answer window ends. Everyone else (web panel, older apps) keeps the normal push, because
 * a data-only message would show them nothing.
 */
export const SELLER_RING_DEVICE_PREFIX = "seller-native";

/** The admin's choice for a closed app / locked phone: repeat the voice, or play it once (default). */
export async function isSellerRingRepeatOn() {
  try {
    const settings = await Setting.findOne({}).select("sellerOrderRingRepeat").lean();
    return settings?.sellerOrderRingRepeat === true;
  } catch {
    return false; // never hold back an order alert because the setting could not be read
  }
}

export function splitSellerRingTokens(notification, tokens, now = Date.now()) {
  const none = { normal: tokens, ringing: [], ringMs: 0 };
  if (notification?.role !== "seller" || notification?.type !== NOTIFICATION_EVENTS.NEW_ORDER) return none;

  const createdAt = notification.createdAt ? new Date(notification.createdAt).getTime() : now;
  const ringMs = DEFAULT_SELLER_TIMEOUT_MS() - Math.max(0, now - createdAt);
  if (ringMs < 1000) return none; // the window is over: an ordinary notification is enough

  const isNative = (t) => String(t.device || "").startsWith(SELLER_RING_DEVICE_PREFIX);
  return { normal: tokens.filter((t) => !isNative(t)), ringing: tokens.filter(isNative), ringMs };
}

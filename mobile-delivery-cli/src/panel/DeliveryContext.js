import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Vibration } from "react-native";
import { useRouter } from "../navigation/router";
import { useAudioPlayer } from "../native/audio";
import * as Location from "../native/location";
import { deliveryApi } from "../api/deliveryApi";
import { apiErrorMessage } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { getOrderSocket, onDeliveryBroadcast, onDeliveryBroadcastWithdrawn, registerDeliveryRoom } from "../realtime/orderSocket";
import { loadHandledIncomingOrderIds, markIncomingOrderHandled } from "../utils/deliveryHandledOrders";
import { loadDeliveryPartnerLocation, saveDeliveryPartnerLocation } from "../utils/deliveryLastLocation";
import { toast } from "../utils/toast";

// Port of delivery/layout/DeliveryLayout.jsx (the logic part): the full-screen "new order request" alert, the
// available-orders safety-net polling (socket -> poll -> notifications), the online location heartbeat, the ringtone.
const VIBRATION = [0, 600, 300, 600, 300, 1000];
let autoOnlineDone = false;

/** Match server `deliverySearchExpiresAt` — progress bar + countdown stay aligned when the alert opens late. */
export function secondsLeftUntilDeliveryExpiry(expiresAt) {
  if (!expiresAt) return 60;
  const ms = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 1000));
}

const isCancelled = (error) => error?.code === "ERR_CANCELED" || error?.name === "CanceledError" || error?.name === "AbortError";

// A polling loop that backs off after errors and wakes up when the app comes back to the front.
// `tick` and `blocked` are read through refs, so the loop is not restarted on every render.
function usePoll(enabled, baseMs, maxMs, blocked, tick) {
  const tickRef = useRef(tick);
  const blockedRef = useRef(blocked);
  tickRef.current = tick;
  blockedRef.current = blocked;
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let timer = null;
    let errors = 0;
    const run = async () => {
      if (cancelled) return;
      if (blockedRef.current()) return;
      if (AppState.currentState !== "active") return;
      try {
        await tickRef.current();
        errors = 0;
      } catch (error) {
        if (!isCancelled(error)) errors += 1;
      }
    };
    const delay = () => (errors ? Math.min(maxMs, baseMs * 2 ** (errors - 1)) : baseMs);
    const schedule = () => {
      if (cancelled) return;
      timer = setTimeout(async () => {
        await run();
        schedule();
      }, delay());
    };
    run();
    schedule();
    const sub = AppState.addEventListener("change", (s) => s === "active" && run());
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [enabled, baseMs, maxMs]);
}


const DeliveryContext = createContext({
  activeOrder: null,
  timeLeft: 0,
  acceptWindowTotal: 60,
  isAcceptingOrder: false,
  availableOrdersCount: 0,
  acceptOffer: async () => {},
  skipOffer: async () => {},
});

export function DeliveryProvider({ children, pathname }) {
  const router = useRouter();
  const { user, token, refreshUser } = useAuth();
  const isOnline = Boolean(user?.isOnline);

  // The rider is Online as soon as the app opens (once per app start): only online riders get the new-order push, so an
  // Offline default would mean no alert at all when the screen is off. Going Offline later by hand is kept until the next start.
  useEffect(() => {
    if (!token) {
      autoOnlineDone = false;
      return;
    }
    if (!user || autoOnlineDone) return;
    autoOnlineDone = true;
    if (user.isOnline) return;
    deliveryApi
      .updateProfile({ isOnline: true })
      .then(() => refreshUser?.())
      .catch(() => {}); // not approved yet / no network: the rider can still switch on by hand
  }, [token, user, refreshUser]);

  const [activeOrder, setActiveOrder] = useState(null);
  const [timeLeft, setTimeLeft] = useState(60);
  const [acceptWindowTotal, setAcceptWindowTotal] = useState(60);
  const [availableOrdersCount, setAvailableOrdersCount] = useState(0);
  const [isAcceptingOrder, setIsAcceptingOrder] = useState(false);

  const shownOrderIdsRef = useRef(new Set());
  const activeOrderRef = useRef(null);
  const acceptInFlightRef = useRef(false);
  const availableReq = useRef({ inFlight: false, controller: null });
  const notificationsReq = useRef({ inFlight: false, controller: null });
  const locationReq = useRef({ inFlight: false, controller: null });
  const ringtone = useAudioPlayer("order_alert");

  // While working an active order, do not stack the global incoming-offer alert.
  const suppressIncoming = /(confirm-delivery|navigation)/.test(pathname || "");
  const suppressRef = useRef(suppressIncoming);
  suppressRef.current = suppressIncoming;

  useEffect(() => {
    activeOrderRef.current = activeOrder;
  }, [activeOrder]);

  useEffect(() => {
    loadHandledIncomingOrderIds().forEach((id) => shownOrderIdsRef.current.add(id));
    loadDeliveryPartnerLocation();
  }, []);

  const markHandled = useCallback((orderId) => {
    shownOrderIdsRef.current = new Set(shownOrderIdsRef.current).add(orderId);
    markIncomingOrderHandled(orderId);
  }, []);

  const applyFromBroadcastPayload = useCallback((payload) => {
    if (!payload?.orderId) return false;
    if (activeOrderRef.current) return true;
    if (shownOrderIdsRef.current.has(payload.orderId)) return true;
    const p = payload.preview;
    if (!p || typeof p.pickup !== "string" || (typeof p.drop !== "string" && typeof p.drop !== "number") || String(p.drop).trim() === "") return false;
    const exp = payload.deliverySearchExpiresAt;
    if (exp && secondsLeftUntilDeliveryExpiry(exp) <= 0) return false;
    shownOrderIdsRef.current = new Set(shownOrderIdsRef.current).add(payload.orderId);
    const total = typeof p.total === "number" ? p.total : Number(p.total) || 0;
    const dropLabel = typeof p.drop === "string" ? p.drop : String(p.drop);
    const earnings = typeof p.earnings === "number" ? p.earnings : Math.round(total * 0.1);
    setActiveOrder({
      id: payload.orderId,
      mongoId: undefined,
      pickup: p.pickup,
      drop: dropLabel,
      distance: p.distance || "Calculating...",
      estTime: p.estTime || "Calculating...",
      value: total,
      earnings,
      expiresAt: payload.deliverySearchExpiresAt || null,
      isReturnPickup: payload.type === "RETURN_PICKUP" || payload.isReturnPickup === true,
      items: payload.items || [],
    });
    return true;
  }, []);

  const applyAvailableOrdersList = useCallback((availableOrders) => {
    setAvailableOrdersCount(availableOrders.length);
    if (activeOrderRef.current) return;
    const newOrder = availableOrders.find((o) => {
      if (shownOrderIdsRef.current.has(o.orderId)) return false;
      if (o.deliverySearchExpiresAt && secondsLeftUntilDeliveryExpiry(o.deliverySearchExpiresAt) <= 0) return false;
      return true;
    });
    if (!newOrder) return;
    shownOrderIdsRef.current = new Set(shownOrderIdsRef.current).add(newOrder.orderId);
    const total = newOrder.pricing?.total || 0;
    const isReturnPickup = newOrder.isReturnPickup || false;
    const earnings = newOrder.returnCommission || newOrder.riderEarnings || newOrder.delivery?.riderEarning || Math.round(total * 0.1);
    setActiveOrder({
      id: newOrder.orderId,
      mongoId: newOrder._id,
      pickup: isReturnPickup ? newOrder.address?.address || "Customer Address" : newOrder.seller?.shopName || "Seller",
      drop: isReturnPickup ? newOrder.seller?.shopName || "Seller Store" : newOrder.address?.address || "Customer Address",
      distance: newOrder.distance || "Calculating...",
      estTime: newOrder.estTime || "Calculating...",
      value: total,
      earnings,
      expiresAt: newOrder.deliverySearchExpiresAt || null,
      isReturnPickup,
      items: newOrder.items || [],
    });
  }, []);

  // ---- ringtone + vibration while an alert is open
  useEffect(() => {
    if (!activeOrder) return undefined;
    try {
      ringtone.loop = true;
      ringtone.volume = 1;
      ringtone.seekTo(0);
      ringtone.play();
    } catch {
      // sound is best effort
    }
    Vibration.vibrate(VIBRATION);
    const v = setInterval(() => Vibration.vibrate(VIBRATION), 3000);
    return () => {
      clearInterval(v);
      Vibration.cancel();
      try {
        ringtone.pause();
      } catch {
        // ignore
      }
    };
  }, [activeOrder, ringtone]);

  const fetchAvailableOrders = useCallback(async () => {
    if (availableReq.current.inFlight) return null;
    availableReq.current.inFlight = true;
    if (availableReq.current.controller) availableReq.current.controller.abort();
    const controller = new AbortController();
    availableReq.current.controller = controller;
    try {
      return await deliveryApi.getAvailableOrders({}, { signal: controller.signal, timeout: 15000 });
    } catch (error) {
      if (isCancelled(error)) return null;
      throw error;
    } finally {
      if (availableReq.current.controller === controller) {
        availableReq.current.controller = null;
        availableReq.current.inFlight = false;
      }
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (notificationsReq.current.inFlight) return null;
    notificationsReq.current.inFlight = true;
    if (notificationsReq.current.controller) notificationsReq.current.controller.abort();
    const controller = new AbortController();
    notificationsReq.current.controller = controller;
    try {
      return await deliveryApi.getNotifications({ signal: controller.signal, timeout: 15000 });
    } catch (error) {
      if (isCancelled(error)) return null;
      throw error;
    } finally {
      if (notificationsReq.current.controller === controller) {
        notificationsReq.current.controller = null;
        notificationsReq.current.inFlight = false;
      }
    }
  }, []);

  const postLocationOnce = useCallback(async (lat, lng) => {
    if (locationReq.current.inFlight) return;
    locationReq.current.inFlight = true;
    if (locationReq.current.controller) locationReq.current.controller.abort();
    const controller = new AbortController();
    locationReq.current.controller = controller;
    try {
      saveDeliveryPartnerLocation(lat, lng);
      await deliveryApi.postLocation({ lat, lng }, { signal: controller.signal, timeout: 10000 });
    } catch {
      /* ignore */
    } finally {
      if (locationReq.current.controller === controller) {
        locationReq.current.controller = null;
        locationReq.current.inFlight = false;
      }
    }
  }, []);

  const isBlocked = () => Boolean(activeOrderRef.current || suppressRef.current);

  // Available-orders polling: the safety net for missed socket broadcasts (15 s, backs off to 60 s).
  usePoll(isOnline, 15000, 60000, isBlocked, async () => {
    const res = await fetchAvailableOrders();
    if (!res) return;
    if (res.data?.success) applyAvailableOrdersList(res.data.results || res.data.result || []);
  });

  // Notifications inbox polling: the third line of defence (25 s, backs off to 90 s).
  usePoll(isOnline, 25000, 90000, isBlocked, async () => {
    const res = await fetchNotifications();
    if (!res?.data?.success) return;
    const result = res.data.result || res.data.data;
    const notifications = result?.notifications || [];
    if (activeOrderRef.current) return;
    for (const n of notifications) {
      const isIncomingOrderType = n.type === "order" || n.type === "RETURN_PICKUP_ASSIGNED";
      if (!isIncomingOrderType || n.isRead || !n.data?.orderId) continue;
      const oid = n.data.orderId;
      if (shownOrderIdsRef.current.has(oid)) continue;
      const fromStored = applyFromBroadcastPayload({
        orderId: oid,
        preview: n.data.preview,
        deliverySearchExpiresAt: n.data.deliverySearchExpiresAt,
        type: n.data.type || n.data.preview?.type,
      });
      if (fromStored) return;
      const r2 = await fetchAvailableOrders();
      if (!r2?.data?.success) return;
      applyAvailableOrdersList(r2.data.results || r2.data.result || []);
      return;
    }
  });

  // Location heartbeat while online: the server matches orders to riders by their last position, so a one-shot fix
  // goes stale. Foreground only (like the web, which stops while the tab is hidden): at most one POST per 30 s.
  useEffect(() => {
    if (!isOnline || !token) return undefined;
    let sub = null;
    let cancelled = false;
    let lastPostAt = 0;
    const req = locationReq.current;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        const granted = perm.granted || (perm.canAskAgain && (await Location.requestForegroundPermissionsAsync()).granted);
        if (!granted || cancelled) return;
        sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 }, (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          saveDeliveryPartnerLocation(lat, lng); // keep the cache fresh for the map and route
          if (AppState.currentState !== "active") return;
          const now = Date.now();
          if (now - lastPostAt < 30000) return;
          lastPostAt = now;
          postLocationOnce(lat, lng);
        });
        if (cancelled) sub.remove();
      } catch {
        // permission denied / no signal: the rider just won't get proximity matches until it works
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
      if (req.controller) req.controller.abort();
    };
  }, [isOnline, token, postLocationOnce]);

  // Socket: new offers and offers taken by someone else.
  useEffect(() => {
    if (!isOnline || !token) return undefined;
    if (user?._id || user?.id) registerDeliveryRoom(user._id || user.id);
    else getOrderSocket();
    return onDeliveryBroadcast((payload) => {
      if (activeOrderRef.current || suppressRef.current) return;
      if (applyFromBroadcastPayload(payload)) return;
      fetchAvailableOrders()
        .then((res) => {
          if (res?.data?.success) applyAvailableOrdersList(res.data.results || res.data.result || []);
        })
        .catch(() => {});
    });
  }, [isOnline, token, user?._id, user?.id, applyAvailableOrdersList, applyFromBroadcastPayload, fetchAvailableOrders]);

  useEffect(() => {
    if (!isOnline || !token) return undefined;
    return onDeliveryBroadcastWithdrawn((payload) => {
      const orderId = payload?.orderId;
      if (!orderId) return;
      markHandled(orderId);
      if (activeOrderRef.current?.id === orderId) {
        acceptInFlightRef.current = false;
        setIsAcceptingOrder(false);
        setActiveOrder(null);
        toast.info("Another delivery partner accepted this order.");
      }
    });
  }, [isOnline, token, markHandled]);

  // Going offline closes any open alert and clears the poll counters.
  useEffect(() => {
    if (!isOnline) {
      setActiveOrder(null);
      setAvailableOrdersCount(0);
    }
  }, [isOnline]);

  const skipOffer = useCallback(async () => {
    const current = activeOrderRef.current;
    if (!current || acceptInFlightRef.current) return;
    try {
      if (current.isReturnPickup) await deliveryApi.rejectReturnPickup(current.id);
      else await deliveryApi.skipOrder(current.id);
      markHandled(current.id);
      setActiveOrder(null);
      toast.info("Order skipped");
    } catch {
      setActiveOrder(null);
    }
  }, [markHandled]);

  // Countdown from the server deadline.
  useEffect(() => {
    if (!activeOrder) return undefined;
    const left = secondsLeftUntilDeliveryExpiry(activeOrder.expiresAt);
    if (left <= 0) {
      if (!acceptInFlightRef.current) {
        skipOffer();
        toast.error("Order request timed out");
      }
      return undefined;
    }
    setAcceptWindowTotal(left);
    setTimeLeft(left);
    const timer = setInterval(() => {
      const next = secondsLeftUntilDeliveryExpiry(activeOrderRef.current?.expiresAt);
      setTimeLeft(next);
      if (next <= 0) {
        clearInterval(timer);
        if (!acceptInFlightRef.current) {
          skipOffer();
          toast.error("Order request timed out");
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeOrder, skipOffer]);

  const acceptOffer = useCallback(async () => {
    const current = activeOrderRef.current;
    if (!current || acceptInFlightRef.current) return;
    if (current.expiresAt && secondsLeftUntilDeliveryExpiry(current.expiresAt) <= 0) {
      toast.error("This request has expired. Try the next one.");
      setActiveOrder(null);
      return;
    }
    acceptInFlightRef.current = true;
    setIsAcceptingOrder(true);
    try {
      // one key per tap: the server ignores a repeated request with the same key
      const idem = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      if (current.isReturnPickup) await deliveryApi.acceptReturnPickup(current.id);
      else await deliveryApi.acceptOrder(current.id, idem);
      toast.success("Order accepted!");
      markHandled(current.id);
      setActiveOrder(null);
      router.push(`/order-details/${encodeURIComponent(String(current.id))}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to accept order"));
      setActiveOrder(null);
    } finally {
      acceptInFlightRef.current = false;
      setIsAcceptingOrder(false);
    }
  }, [markHandled, router]);

  const value = useMemo(
    () => ({ activeOrder, timeLeft, acceptWindowTotal, isAcceptingOrder, availableOrdersCount, acceptOffer, skipOffer }),
    [activeOrder, timeLeft, acceptWindowTotal, isAcceptingOrder, availableOrdersCount, acceptOffer, skipOffer],
  );
  return <DeliveryContext.Provider value={value}>{children}</DeliveryContext.Provider>;
}

export const useDelivery = () => useContext(DeliveryContext);

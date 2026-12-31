import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Vibration } from "react-native";
import { useAudioPlayer } from "../native/audio";
import { stopOrderRings } from "../native/orderRing";
import { sellerApi } from "../api/sellerApi";
import { subscribeLive } from "../live/live";
import { useAuth } from "../auth/AuthContext";
import { getOrderSocket, onSellerOrderNew, onOrderStatusUpdate, onReturnDropOtp } from "../realtime/orderSocket";
import { toast } from "../utils/toast";

// Port of the data side of shared/layout/DashboardLayout.jsx for the seller:
// one shared orders list (polled every 15 s + socket), the earnings numbers, the "New Order Received!" alert
// with ringtone / vibration / countdown, and the "Rider at Store!" return OTP alert.
// Contexts match the web: SellerOrdersContext {orders, ordersLoading, refreshOrders},
// SellerEarningsContext {earningsData, earningsLoading, refreshEarnings}.
const POLL_INTERVAL_MS = 15000;
const VIBRATION = [0, 600, 300, 600, 300, 1000];

export const defaultEarnings = { balances: {}, ledger: [], monthlyChart: [] };

export const PanelContext = createContext({
  orders: [],
  ordersLoading: false,
  refreshOrders: () => {},
  earningsData: defaultEarnings,
  earningsLoading: false,
  refreshEarnings: () => {},
  newOrderAlert: null,
  timeLeft: 0,
  windowTotal: 300,
  acceptOrder: () => {},
  declineOrder: () => {},
  returnOtpAlert: null,
  dismissReturnOtp: () => {},
});

/** Match server `sellerPendingExpiresAt`. Default window is 300 s (5 min). */
export function secondsLeftUntilSellerExpiry(order) {
  if (!order) return 0;
  const raw = order.sellerPendingExpiresAt ?? order.expiresAt;
  if (!raw) return 300;
  return Math.max(0, Math.ceil((new Date(raw).getTime() - Date.now()) / 1000));
}

export function formatTimeLeft(sec) {
  if (sec <= 0) return "0s";
  const mins = Math.floor(sec / 60);
  const rest = sec % 60;
  return mins > 0 ? `${mins}m ${String(rest).padStart(2, "0")}s` : `${rest}s`;
}

function isSellerAlertEligible(order) {
  if (!order?.orderId) return false;
  const ws = String(order.workflowStatus || "").toUpperCase();
  const status = String(order.status || "").toLowerCase();
  const hasExpiry = Boolean(order.sellerPendingExpiresAt ?? order.expiresAt);
  if (hasExpiry && secondsLeftUntilSellerExpiry(order) <= 0) return false;
  if (ws) return ws === "SELLER_PENDING";
  return status === "pending"; // older payloads without workflowStatus
}

export function PanelProvider({ children, pathname }) {
  const { token } = useAuth();
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [earningsData, setEarningsData] = useState(defaultEarnings);
  const [earningsLoading, setEarningsLoading] = useState(false);
  const [newOrderAlert, setNewOrderAlert] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [returnOtpAlert, setReturnOtpAlert] = useState(null);

  const alertRef = useRef(null);
  const shownIds = useRef(new Set());
  const firstLoad = useRef(true);
  const inFlight = useRef(false);
  const fetchRef = useRef(null);
  const windowTotal = useRef(300);
  const earningsFetched = useRef(false);
  const accepting = useRef(false);

  const ringtone = useAudioPlayer("new_order_voice");

  const setAlert = useCallback((order) => {
    alertRef.current = order;
    setNewOrderAlert(order);
  }, []);

  // ---- orders: first load, 15 s poll, socket, back to foreground
  useEffect(() => {
    if (!token) {
      setOrders([]);
      return undefined;
    }
    let alive = true;
    firstLoad.current = true;
    shownIds.current = new Set();
    const fetchOrders = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const res = await sellerApi.getOrders();
        if (!alive || !res?.data?.success) return;
        const payload = res.data.result || {};
        const raw = Array.isArray(payload.items) ? payload.items : res.data.results || [];
        const all = Array.isArray(raw) ? raw : [];
        setOrders(all);
        const pending = all.filter(isSellerAlertEligible);
        if (firstLoad.current) {
          shownIds.current = new Set(pending.map((o) => o.orderId).filter(Boolean));
          firstLoad.current = false;
          // an unexpired pending order exists right now: alert immediately
          const active = pending.find((o) => secondsLeftUntilSellerExpiry(o) > 0);
          if (active && !alertRef.current) setAlert(active);
          return;
        }
        const fresh = pending.find((o) => !shownIds.current.has(o.orderId) && secondsLeftUntilSellerExpiry(o) > 0);
        if (!fresh || alertRef.current) return;
        shownIds.current = new Set(shownIds.current).add(fresh.orderId);
        setAlert(fresh);
      } catch {
        // keep the last list; the next poll tries again
      } finally {
        inFlight.current = false;
        if (alive) setOrdersLoading(false);
      }
    };
    fetchRef.current = fetchOrders;
    setOrdersLoading(true);
    fetchOrders();
    const timer = setInterval(fetchOrders, POLL_INTERVAL_MS);
    const sub = AppState.addEventListener("change", (s) => s === "active" && fetchOrders());
    getOrderSocket();
    const offLive = subscribeLive((topics) => topics.includes("activity") && fetchOrders());
    const offNew = onSellerOrderNew(() => fetchOrders());
    const offStatus = onOrderStatusUpdate(() => fetchOrders());
    const offDrop = onReturnDropOtp((payload) => setReturnOtpAlert(payload));
    return () => {
      alive = false;
      clearInterval(timer);
      sub.remove();
      offLive();
      offNew();
      offStatus();
      offDrop();
    };
  }, [token, setAlert]);

  // ---- the app is open: it takes over from the ringing notification
  useEffect(() => {
    const clear = (state) => state === "active" && stopOrderRings().catch(() => {});
    clear(AppState.currentState);
    const sub = AppState.addEventListener("change", clear);
    return () => sub.remove();
  }, []);

  // ---- voice alert (in a loop) + vibration while an alert is open and the app is on screen;
  // in the background the ringing notification does this, so the two never play over each other
  useEffect(() => {
    if (!newOrderAlert) return undefined;
    let v = null;
    const stop = () => {
      clearInterval(v);
      v = null;
      Vibration.cancel();
      try {
        ringtone.pause();
      } catch {
        // ignore
      }
    };
    const start = () => {
      if (v) return;
      try {
        ringtone.loop = true;
        ringtone.volume = 1;
        ringtone.seekTo(0);
        ringtone.play();
      } catch {
        // sound is optional
      }
      Vibration.vibrate(VIBRATION);
      v = setInterval(() => Vibration.vibrate(VIBRATION), 3000);
    };
    if (AppState.currentState !== "background") start();
    const sub = AppState.addEventListener("change", (state) => (state === "active" ? start() : stop()));
    return () => {
      sub.remove();
      stop();
    };
  }, [newOrderAlert, ringtone]);

  // ---- countdown from the server deadline
  useEffect(() => {
    if (!newOrderAlert) return undefined;
    const left = secondsLeftUntilSellerExpiry(newOrderAlert);
    if (left <= 0) {
      setAlert(null);
      toast.info("This order is waiting for you. It stays Pending: confirm it from the Orders page.");
      return undefined;
    }
    windowTotal.current = left;
    setTimeLeft(left);
    const timer = setInterval(() => {
      const next = secondsLeftUntilSellerExpiry(alertRef.current);
      setTimeLeft(next);
      if (next <= 0) {
        clearInterval(timer);
        setAlert(null);
        toast.info("Time is up for the quick answer. The order stays Pending: confirm it from the Orders page.");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [newOrderAlert, setAlert]);

  const refreshOrders = useCallback(() => fetchRef.current && fetchRef.current(), []);

  // ---- earnings (fetched when an earnings / money page is open, like the web)
  const loadEarnings = useCallback(async (quiet) => {
    if (quiet !== true) setEarningsLoading(true);
    try {
      const res = await sellerApi.getEarnings();
      const raw = res?.data?.result ?? res?.data?.data;
      if (res?.data?.success && raw && typeof raw === "object") {
        setEarningsData({
          balances: raw.balances ?? {},
          ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
          monthlyChart: Array.isArray(raw.monthlyChart) ? raw.monthlyChart : [],
        });
      }
    } catch {
      // keep the previous numbers
    } finally {
      setEarningsLoading(false);
      earningsFetched.current = true;
    }
  }, []);
  const refreshEarnings = useCallback(() => {
    earningsFetched.current = false;
    return loadEarnings();
  }, [loadEarnings]);

  const onEarningsRoute = /earnings|withdrawals|transactions/.test(pathname || "");
  useEffect(() => {
    if (!token) return;
    if (!onEarningsRoute) {
      earningsFetched.current = false;
      return;
    }
    if (earningsFetched.current) return;
    earningsFetched.current = true;
    loadEarnings();
  }, [token, onEarningsRoute, loadEarnings]);

  // an order was settled or a payout made while a money page is open: new numbers, no spinner
  useEffect(() => {
    if (!token || !onEarningsRoute) return undefined;
    return subscribeLive((topics) => topics.includes("activity") && loadEarnings(true));
  }, [token, onEarningsRoute, loadEarnings]);

  // ---- accept / decline from the alert
  const acceptOrder = useCallback(
    async (orderId) => {
      if (accepting.current) return;
      accepting.current = true;
      try {
        await sellerApi.updateOrderStatus(orderId, { status: "confirmed" });
        toast.success(`Order #${orderId} Accepted!`);
        setAlert(null);
        refreshOrders();
      } catch (error) {
        const msg = error?.response?.data?.message || "Failed to accept order";
        const low = String(msg).toLowerCase();
        if (low.includes("not available") || low.includes("expired")) {
          setAlert(null);
          refreshOrders();
        }
        toast.error(msg);
      } finally {
        accepting.current = false;
      }
    },
    [setAlert, refreshOrders],
  );

  const declineOrder = useCallback(
    async (orderId) => {
      if (accepting.current) return;
      accepting.current = true;
      try {
        await sellerApi.updateOrderStatus(orderId, { status: "cancelled" });
        toast.error(`Order #${orderId} Declined`);
        setAlert(null);
        refreshOrders();
      } catch (error) {
        toast.error(error?.response?.data?.message || "Failed to update order");
      } finally {
        accepting.current = false;
      }
    },
    [setAlert, refreshOrders],
  );

  const value = useMemo(
    () => ({
      orders,
      ordersLoading,
      refreshOrders,
      earningsData,
      earningsLoading,
      refreshEarnings,
      newOrderAlert,
      timeLeft,
      windowTotal: windowTotal.current,
      acceptOrder,
      declineOrder,
      returnOtpAlert,
      dismissReturnOtp: () => setReturnOtpAlert(null),
    }),
    [orders, ordersLoading, refreshOrders, earningsData, earningsLoading, refreshEarnings, newOrderAlert, timeLeft, acceptOrder, declineOrder, returnOtpAlert],
  );
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>;
}

export const usePanel = () => useContext(PanelContext);
// Same names the web pages use
export const useSellerOrders = () => {
  const { orders, ordersLoading, refreshOrders } = useContext(PanelContext);
  return { orders, ordersLoading, refreshOrders };
};
export const useSellerEarnings = () => {
  const { earningsData, earningsLoading, refreshEarnings } = useContext(PanelContext);
  return { earningsData, earningsLoading, refreshEarnings };
};

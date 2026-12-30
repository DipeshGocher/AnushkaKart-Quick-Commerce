import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator, Linking, AppState, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import * as Clipboard from "../native/clipboard";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, ChevronDown, ChevronUp, Home as HomeIcon, User, X, Package, Truck, CheckCircle, Clock, CreditCard, Download, Phone, MessageSquare, ArrowRight, Store, Navigation2, Star, AlertCircle, QrCode, Copy, Check, MessageCircle, Banknote } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { useSettings } from "../settings/SettingsContext";
import { isAwaitingUpiApproval } from "../utils/upiPending";
import { COD_ADVANCE_LABEL, getCodAdvance } from "../utils/codAdvance";
import { getLegacyStatusFromOrder } from "../utils/orderStatus";
import { getPaymentDisplay as getPaymentInfo } from "../utils/paymentDisplay";
import { customerReturnLabel, customerReturnMinutes } from "../utils/platformRules";
import { getDisputeInfo } from "../utils/returnQc";
import { getCourierDeliveryDateText } from "../utils/delivery";
import { applyCloudinaryTransform } from "../utils/imageUtils";
import { toast } from "../utils/toast";
import { coordsToLatLng, hasValidLatLng, distanceMeters, formatArrivalTime, formatArrivingIn, formatDistance, estimateMinutesFromDistance, getTrackingRoutePhase, matchesOrderIdentifier, ROUTE_REFRESH_THRESHOLD_M, ROUTE_REFRESH_INTERVAL_MS } from "./trackingMath";
import { subscribeToOrderLocation, subscribeToOrderRoute } from "../realtime/trackingClient";
import { getOrderSocket, joinOrderRoom, leaveOrderRoom, onOrderStatusUpdate, onCustomerOtp, onReturnPickupOtp } from "../realtime/orderSocket";
import { useOrderIdentifiers, resolveOrderIdentifiers } from "../realtime/useOrderIdentifiers";
import RazorpayCheckout from "../payment/RazorpayCheckout";
import OrderBanner from "./OrderBanner";
import OrderProductsForYou from "./OrderProductsForYou";
import { orderStatusLine } from "./orderTimeline";
import ReturnProgressTracker from "./ReturnProgressTracker";
import DeliveryOtpDisplay from "./DeliveryOtpDisplay";
import InvoiceModal from "./InvoiceModal";
import HelpModal from "./HelpModal";
import OrderUtrModal from "./OrderUtrModal";
import ReviewSubmissionModal from "./ReviewSubmissionModal";
import { ReturnRequestModal, DisputeModal } from "./ReturnModals";
import { colors, fonts } from "../theme";

// Port of customer/pages/OrderDetailPage.jsx: status tracker, delivery OTP (live), payment + UPI UTR, return & refund,
// invoice (PDF share), help, review. The live map is not shown (it was removed on the web too); the rider position
// from Firebase still feeds the arrival time and the "open in Maps" button.
const PAYMENT_KIND_STYLE = {
  upi: { icon: QrCode, iconBg: "#ECFDF5", iconColor: "#059669" },
  cod: { icon: Banknote, iconBg: "#FFFBEB", iconColor: "#D97706" },
  online: { icon: CreditCard, iconBg: "#EFF6FF", iconColor: "#2563EB" },
};
const PAYMENT_TONE_STYLE = {
  success: { badgeBg: "#ECFDF5", badgeText: "#047857", badgeBorder: "#A7F3D0", dot: "#10B981" },
  warning: { badgeBg: "#FFFBEB", badgeText: "#B45309", badgeBorder: "#FDE68A", dot: "#F59E0B" },
  danger: { badgeBg: "#FFF1F2", badgeText: "#BE123C", badgeBorder: "#FECDD3", dot: "#F43F5E" },
  info: { badgeBg: "#F0F9FF", badgeText: "#0369A1", badgeBorder: "#BAE6FD", dot: "#0EA5E9" },
};
const getPaymentDisplay = (order) => {
  const info = getPaymentInfo(order);
  return { ...info, ...PAYMENT_KIND_STYLE[info.kind], ...PAYMENT_TONE_STYLE[info.tone] };
};

const STATUS_TONE = {
  green: { bg: "#16A34A", fg: "#15803D" },
  red: { bg: "#DC2626", fg: "#B91C1C" },
  amber: { bg: "#F59E0B", fg: "#B45309" },
  blue: { bg: "#2563EB", fg: "#1D4ED8" },
};

const dateTimeIn = (d) => new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export default function OrderDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams();
  const orderId = String(id || "");
  const { settings } = useSettings();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [returnDetails, setReturnDetails] = useState(null);
  const [showInvoice, setShowInvoice] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [requestingReturn, setRequestingReturn] = useState(false);
  const [showDispute, setShowDispute] = useState(false);
  const [submittingDispute, setSubmittingDispute] = useState(false);
  const [reviewProduct, setReviewProduct] = useState(null);
  const [reviewedIds, setReviewedIds] = useState([]);
  const [liveLocation, setLiveLocation] = useState(null);
  const [routePolyline, setRoutePolyline] = useState(null);
  const [handoffOtp, setHandoffOtp] = useState(null);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const [utrOpen, setUtrOpen] = useState(false);
  const [utrInitial, setUtrInitial] = useState("");
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [returnCountdown, setReturnCountdown] = useState(null);
  const [rzp, setRzp] = useState(null);
  const [paying, setPaying] = useState(false);
  const [paymentTimeLeft, setPaymentTimeLeft] = useState(null);
  const [paymentExpired, setPaymentExpired] = useState(false);

  const upiId = settings?.upiId || "";
  const upiDisplayName = settings?.upiDisplayName || settings?.appName || "";
  const supportWhatsapp = settings?.supportWhatsappNumber || settings?.whatsappNumber || "";

  const isShiprocketOrder = order?.fulfillmentType === "SHIPROCKET";
  const returnWindowLabel = customerReturnLabel(settings, isShiprocketOrder, order);
  const routeOriginRef = useRef(null);
  const routeRequestRef = useRef({ phase: "", startedAt: 0 });
  const refreshRef = useRef({ inFlight: false, lastAt: 0 });
  const extraRoomRef = useRef("");
  const submittingUtrRef = useRef(false);
  const returnBusyRef = useRef(false);

  const { canonicalOrderId, identifiersRef, extraRoomId } = useOrderIdentifiers(orderId, order);
  const resolveLookupId = (ord) => resolveOrderIdentifiers(ord, orderId).lookupId || "";

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/orders");
  }, [router]);

  const status = order ? getLegacyStatusFromOrder(order) : null;

  const effectiveWindowExpiresAt = useMemo(() => {
    if (returnDetails?.returnWindowExpiresAt) return new Date(returnDetails.returnWindowExpiresAt).getTime();
    if (order?.returnWindowExpiresAt) return new Date(order.returnWindowExpiresAt).getTime();
    if (order?.deliveredAt) return new Date(order.deliveredAt).getTime() + customerReturnMinutes(settings, isShiprocketOrder) * 60 * 1000;
    return null;
  }, [returnDetails?.returnWindowExpiresAt, order?.returnWindowExpiresAt, order?.deliveredAt, isShiprocketOrder, settings]);

  useEffect(() => {
    if (!effectiveWindowExpiresAt) {
      setReturnCountdown(null);
      return undefined;
    }
    const update = () => {
      const diff = effectiveWindowExpiresAt - Date.now();
      if (diff <= 0) return setReturnCountdown("Expired");
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      if (days > 0) setReturnCountdown(`${days}d ${hours}h`);
      else if (hours > 0) setReturnCountdown(`${hours}h ${minutes}m`);
      else setReturnCountdown(`${Math.max(1, minutes)}m`);
    };
    update();
    const t = setInterval(update, 30000);
    return () => clearInterval(t);
  }, [effectiveWindowExpiresAt]);

  // A UPI QR order whose payment admin has not approved yet is not a placed order: show the waiting page.
  useEffect(() => {
    if (isAwaitingUpiApproval(order)) router.replace(`/payment-pending/${order.orderId || orderId}`);
  }, [order, orderId, router]);

  // first load
  useEffect(() => {
    if (!orderId || orderId === "undefined" || orderId === "null") {
      router.replace("/orders");
      return undefined;
    }
    let alive = true;
    (async () => {
      try {
        refreshRef.current.inFlight = true;
        const response = await customerApi.getOrderDetails(orderId);
        const ord = response.data.result;
        if (!alive) return;
        setOrder(ord);
        try {
          const retRes = await customerApi.getReturnDetails(resolveLookupId(ord));
          if (!alive) return;
          const ret = retRes.data.result;
          setReturnDetails(ret);
          if (ret?.returnPickupOtp) setHandoffOtp(ret.returnPickupOtp);
        } catch {
          if (alive) setReturnDetails(null);
        }
      } catch {
        toast.error("Failed to load order details");
      } finally {
        refreshRef.current.inFlight = false;
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  // realtime: status updates, delivery / return OTP
  useEffect(() => {
    if (!orderId) return undefined;
    getOrderSocket();
    joinOrderRoom(orderId);
    if (order?.orderId && order.orderId !== orderId) joinOrderRoom(order.orderId);

    const refresh = () => {
      const now = Date.now();
      if (refreshRef.current.inFlight) return;
      if (now - refreshRef.current.lastAt < 2000) return;
      refreshRef.current.lastAt = now;
      refreshRef.current.inFlight = true;
      customerApi
        .getOrderDetails(orderId)
        .then(async (r) => {
          const ord = r.data.result;
          setOrder(ord);
          try {
            const retRes = await customerApi.getReturnDetails(resolveLookupId(ord));
            setReturnDetails(retRes.data.result);
          } catch {
            setReturnDetails(null);
          }
        })
        .catch(() => {})
        .finally(() => {
          refreshRef.current.inFlight = false;
        });
    };

    const offStatus = onOrderStatusUpdate((payload) => {
      const ws = String(payload?.workflowStatus || "").toUpperCase();
      if (ws || payload?.status || payload?.shiprocket) {
        setOrder((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            ...(ws && { workflowStatus: ws }),
            ...(payload?.status && { status: payload.status }),
            ...(payload?.pickupReadyAt && { pickupReadyAt: payload.pickupReadyAt }),
            ...(ws === "DELIVERED" && { status: "delivered" }),
            ...(ws === "DELIVERY_SEARCH" && { status: "confirmed" }),
            ...(ws === "PICKUP_READY" && { status: "packed" }),
            ...(ws === "OUT_FOR_DELIVERY" && { status: "out_for_delivery" }),
            ...(ws === "CANCELLED" && { status: "cancelled" }),
            ...(payload?.shiprocket && { shiprocket: { ...(prev.shiprocket || {}), ...payload.shiprocket } }),
          };
        });
      }
      refresh();
    });
    const offOtp = onCustomerOtp((payload) => {
      if (matchesOrderIdentifier(payload?.orderId, identifiersRef.current) && (payload?.code || payload?.otp)) {
        setHandoffOtp(payload.code || payload.otp);
        toast.info("Delivery OTP received — share with rider if asked.");
      }
    });
    const offReturnOtp = onReturnPickupOtp((payload) => {
      if (matchesOrderIdentifier(payload?.orderId, identifiersRef.current) && payload?.otp) {
        setHandoffOtp(payload.otp);
        toast.info("Return pickup OTP received — share with rider.");
      }
    });
    // coming back to the app: the socket may have missed events
    const appSub = AppState.addEventListener("change", (s) => s === "active" && refresh());

    return () => {
      offStatus();
      offOtp();
      offReturnOtp();
      appSub.remove();
      leaveOrderRoom(orderId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return undefined;
    const next = extraRoomId;
    if (extraRoomRef.current && extraRoomRef.current !== next) {
      leaveOrderRoom(extraRoomRef.current);
      extraRoomRef.current = "";
    }
    if (next && extraRoomRef.current !== next) {
      joinOrderRoom(next);
      extraRoomRef.current = next;
    }
    return () => {
      if (extraRoomRef.current) {
        leaveOrderRoom(extraRoomRef.current);
        extraRoomRef.current = "";
      }
    };
  }, [orderId, extraRoomId]);

  // Firebase: rider's live position + cached route
  useEffect(() => {
    if (!orderId) return undefined;
    if (status === "delivered" || status === "cancelled") return undefined;
    const unsubLoc = subscribeToOrderLocation(orderId, (loc) => {
      if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) setLiveLocation({ lat: loc.lat, lng: loc.lng });
    });
    const unsubRoute = subscribeToOrderRoute(orderId, (routeData) => {
      if (routeData?.polyline) setRoutePolyline(routeData);
    });
    return () => {
      unsubLoc();
      unsubRoute();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, canonicalOrderId]);

  useEffect(() => {
    const iv = setInterval(() => setClockTick(Date.now()), 30000);
    return () => clearInterval(iv);
  }, []);

  const handleOpenInMaps = () => {
    const loc = order?.address?.location;
    const dest = loc && typeof loc.lat === "number" && typeof loc.lng === "number" && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) ? loc : null;
    const rider = liveLocation && typeof liveLocation.lat === "number" && typeof liveLocation.lng === "number" ? liveLocation : null;
    let url = "https://maps.google.com";
    if (rider && dest) url = `https://www.google.com/maps/dir/?api=1&origin=${rider.lat},${rider.lng}&destination=${dest.lat},${dest.lng}`;
    else if (dest) url = `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}`;
    Linking.openURL(url).catch(() => toast.error("Could not open Maps."));
  };

  // a scheduler may cancel an expired seller alert in another process: poll while pending
  useEffect(() => {
    if (!orderId || status !== "pending" || order?.workflowStatus === "CREATED") return undefined;
    let active = true;
    const interval = setInterval(() => {
      if (AppState.currentState !== "active") return;
      customerApi
        .getOrderDetails(orderId)
        .then((response) => {
          if (active && response.data?.result) setOrder(response.data.result);
        })
        .catch(() => {});
    }, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [orderId, status, order?.workflowStatus]);

  const isAwaitingOnlinePayment = useMemo(() => {
    if (!order) return false;
    const isOnline = order.paymentMode === "ONLINE" || order.paymentMode === "online" || order.payment?.method === "online";
    const isPaid = order.paymentStatus === "PAID" || order.paymentStatus === "completed" || order.payment?.status === "completed";
    const isCancelled = status === "cancelled" || order.status === "cancelled" || order.workflowStatus === "CANCELLED";
    // a COD order whose advance is not paid yet waits for payment in the same way
    const advancePending = order.codAdvance?.status === "PENDING";
    return ((isOnline && !isPaid) || advancePending) && !isCancelled;
  }, [order, status]);

  // 15 minute online payment countdown
  useEffect(() => {
    if (!isAwaitingOnlinePayment || !order) {
      setPaymentTimeLeft(null);
      setPaymentExpired(false);
      return undefined;
    }
    const expiryTime = order.expiresAt ? new Date(order.expiresAt).getTime() : order.stockReservation?.expiresAt ? new Date(order.stockReservation.expiresAt).getTime() : order.createdAt ? new Date(order.createdAt).getTime() + 15 * 60 * 1000 : null;
    if (!expiryTime) {
      setPaymentTimeLeft(null);
      return undefined;
    }
    const tick = () => {
      const remainingMs = expiryTime - Date.now();
      if (remainingMs <= 0) {
        setPaymentTimeLeft("00:00");
        setPaymentExpired(true);
        return;
      }
      setPaymentExpired(false);
      setPaymentTimeLeft(`${String(Math.floor(remainingMs / 60000)).padStart(2, "0")}:${String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, "0")}`);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [isAwaitingOnlinePayment, order]);

  const sellerLocation = coordsToLatLng(order?.seller?.location?.coordinates) || order?.delivery?.pickupLocation || null;
  const routePhase = getTrackingRoutePhase(order);
  const routeMatchesPhase = routePhase === "pickup" ? (routePolyline?.phase ? routePolyline.phase === routePhase : !!routePolyline?.polyline) : routePolyline?.phase === routePhase;
  const activeRoutePolyline = routeMatchesPhase ? routePolyline : null;

  const estimatedArrival = useMemo(() => {
    if (!order) return { arrivalTimeText: "--", arrivingInText: "--" };
    if (status === "delivered") return { arrivalTimeText: "Arrived", arrivingInText: "Delivered" };
    if (order?.fulfillmentType === "SHIPROCKET") {
      const fallbackDate = getCourierDeliveryDateText(order?.createdAt || new Date(), 4);
      return {
        arrivalTimeText: order?.shiprocket?.etd || `Delivery by ${fallbackDate}`,
        arrivingInText: order?.deliveryEstimate && !order.deliveryEstimate.toLowerCase().includes("day") ? order.deliveryEstimate : fallbackDate,
        totalDistanceText: "Standard Courier",
      };
    }
    const targetLocation = routePhase === "delivery" ? order?.address?.location : sellerLocation;
    let minutes = null;
    const routeDurationSeconds = Number(activeRoutePolyline?.duration);
    if (Number.isFinite(routeDurationSeconds) && routeDurationSeconds > 0) minutes = routeDurationSeconds / 60;
    else {
      const routeDistanceMeters = Number(activeRoutePolyline?.distanceMeters);
      minutes = estimateMinutesFromDistance(routeDistanceMeters) ?? estimateMinutesFromDistance(distanceMeters(liveLocation, targetLocation));
    }
    if (!Number.isFinite(minutes) || minutes <= 0) minutes = status === "confirmed" ? 12 : 8;
    const arrivalMs = clockTick + minutes * 60 * 1000;
    const savedM = Number(order?.delivery?.routeDistanceMeters);
    const savedKm = Number(order?.delivery?.routeDistanceKm);
    const roadDistanceMeters = Number.isFinite(savedM) && savedM > 0 ? savedM : Number.isFinite(savedKm) && savedKm > 0 ? savedKm * 1000 : null;
    const directDistanceMeters = roadDistanceMeters ? null : distanceMeters(sellerLocation, order?.delivery?.customerLocation || order?.address?.location);
    const totalDistanceText = roadDistanceMeters ? formatDistance(roadDistanceMeters) : directDistanceMeters > 0 ? `~${formatDistance(directDistanceMeters)}` : "Unavailable";
    return { arrivalTimeText: formatArrivalTime(arrivalMs), arrivingInText: formatArrivingIn(minutes), totalDistanceText };
  }, [activeRoutePolyline?.distanceMeters, activeRoutePolyline?.duration, liveLocation, order, routePhase, sellerLocation, status, clockTick]);

  // cached route for the arrival time (same rules as the web page)
  useEffect(() => {
    if (!orderId || status === "delivered" || status === "cancelled" || order?.fulfillmentType === "SHIPROCKET") return undefined;
    const currentOrigin = hasValidLatLng(liveLocation) ? { lat: liveLocation.lat, lng: liveLocation.lng } : sellerLocation;
    if (!currentOrigin || !hasValidLatLng(currentOrigin)) return undefined;
    const originDrift = routeOriginRef.current && hasValidLatLng(routeOriginRef.current) ? distanceMeters(routeOriginRef.current, currentOrigin) : null;
    const routeIsFresh = activeRoutePolyline?.polyline && originDrift !== null && originDrift < ROUTE_REFRESH_THRESHOLD_M && routePhase === activeRoutePolyline?.phase;
    if (routeIsFresh) return undefined;
    const now = Date.now();
    if (routeRequestRef.current.phase === routePhase && now - routeRequestRef.current.startedAt < ROUTE_REFRESH_INTERVAL_MS && (originDrift === null || originDrift < ROUTE_REFRESH_THRESHOLD_M)) return undefined;
    routeRequestRef.current = { phase: routePhase, startedAt: now };
    let ignore = false;
    customerApi
      .getOrderRoute(orderId, { phase: routePhase, originLat: currentOrigin.lat, originLng: currentOrigin.lng, _t: now })
      .then((response) => {
        if (ignore) return;
        const next = response.data?.result;
        if (next?.polyline) {
          setRoutePolyline(next);
          routeOriginRef.current = currentOrigin;
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoutePolyline?.polyline, liveLocation, orderId, routePhase, status]);

  const reloadOrder = async () => {
    const [orderRes, retRes] = await Promise.all([customerApi.getOrderDetails(orderId), customerApi.getReturnDetails(resolveLookupId(order))]);
    setOrder(orderRes.data.result);
    setReturnDetails(retRes.data.result);
  };

  const canRequestReturn = () => {
    if (!order) return false;
    if (order.status === "cancelled") return false;
    if (order.status !== "delivered") return false;
    if (returnDetails && returnDetails.returnStatus && returnDetails.returnStatus !== "none" && returnDetails.returnStatus !== null) return false;
    if (effectiveWindowExpiresAt && Date.now() > effectiveWindowExpiresAt) return false;
    return Array.isArray(order.items) && order.items.some((item) => item.isReturnable !== false && item.product?.isReturnable !== false);
  };

  const handleReturnSubmit = async (payload) => {
    if (!order || returnBusyRef.current) return;
    returnBusyRef.current = true;
    setRequestingReturn(true);
    try {
      await customerApi.requestReturn(order.orderId, payload);
      toast.success("Return request submitted");
      setShowReturnModal(false);
      await reloadOrder();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to submit return request");
    } finally {
      returnBusyRef.current = false;
      setRequestingReturn(false);
    }
  };

  const handleDisputeSubmit = async ({ reason, images }, reset) => {
    if (!order || submittingDispute) return;
    setSubmittingDispute(true);
    try {
      await customerApi.raiseReturnDispute(resolveLookupId(order), { reason, images });
      toast.success("Dispute submitted. Our team will review it.");
      setShowDispute(false);
      reset?.();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not submit your dispute.");
    } finally {
      // always re-read: the window may have closed or someone may have decided meanwhile
      try {
        const retRes = await customerApi.getReturnDetails(resolveLookupId(order));
        setReturnDetails(retRes.data.result);
      } catch {
        // keep the old view
      }
      setSubmittingDispute(false);
    }
  };

  const handleUtrSubmit = async (utr) => {
    const cleanUtr = String(utr || "").trim();
    if (!/^\d{12}$/.test(cleanUtr)) return toast.error("Please enter a valid 12-digit numeric UTR");
    if (submittingUtrRef.current) return;
    submittingUtrRef.current = true;
    setSubmittingUtr(true);
    try {
      const res = await customerApi.submitOrderUtr(order?.orderId || orderId, { utrNumber: cleanUtr });
      if (res.data?.success) {
        toast.success("UTR submitted successfully! Awaiting admin verification.");
        setUtrOpen(false);
        customerApi.getOrderDetails(orderId).then((r) => r.data?.result && setOrder(r.data.result)).catch(() => {});
      } else {
        toast.error(res.data?.message || "Failed to submit UTR");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to submit UTR");
    } finally {
      submittingUtrRef.current = false;
      setSubmittingUtr(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!order || paying) return;
    setPaying(true);
    try {
      const paymentRef = Number(order.checkoutGroupSize || 1) > 1 ? order.checkoutGroupId || order.orderId : order.orderId;
      toast.info("Initiating payment...");
      const response = await customerApi.createPaymentOrder({ orderRef: paymentRef });
      if (!response.data.success) {
        toast.error(response.data.message || "Failed to initiate payment");
        setPaying(false);
        return;
      }
      const paymentData = response.data.result?.payment;
      const merchantOrderId = paymentData?.gatewayOrderId;
      const razorpayOrderId = paymentData?.rawGatewayResponse?.razorpayOrderId;
      const razorpayKeyId = paymentData?.rawGatewayResponse?.keyId;
      if (!razorpayOrderId || !razorpayKeyId) {
        toast.error("Razorpay checkout is not configured correctly");
        setPaying(false);
        return;
      }
      setRzp({
        merchantOrderId,
        options: {
          key: razorpayKeyId,
          amount: paymentData?.amount,
          currency: "INR",
          name: "Anushka Connect",
          description: `Payment for Order ${paymentRef}`,
          order_id: razorpayOrderId,
          prefill: { contact: order?.deliveryAddress?.phone || "" },
          theme: { color: "#000000" },
        },
      });
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || "Unable to start payment. Please try again later.");
      setPaying(false);
    }
  };

  const onRzpSuccess = async (msg) => {
    const ctx = rzp;
    setRzp(null);
    try {
      await customerApi.verifyOnlineOrderPayment(order.orderId, { merchantOrderId: ctx.merchantOrderId, transactionId: msg.paymentId, razorpayOrderId: msg.orderId, signature: msg.signature });
    } catch (error) {
      toast.error(error?.response?.data?.message || "Payment is awaiting confirmation. Check status before retrying.");
    }
    setPaying(false);
    router.push(`/payment-status?merchantOrderId=${encodeURIComponent(ctx.merchantOrderId || "")}`);
  };
  const onRzpFailed = (description) => {
    setRzp(null);
    setPaying(false);
    toast.error(description || "Payment failed");
  };
  const onRzpDismiss = () => {
    setRzp(null);
    setPaying(false);
  };

  const copyOrderId = async (value) => {
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      setCopiedId(true);
      toast.success("Order ID copied");
      setTimeout(() => setCopiedId(false), 2500);
    } catch {
      toast.error("Could not copy. Please copy it manually.");
    }
  };

  const openUtr = (initial) => {
    setUtrInitial(initial || "");
    setUtrOpen(true);
  };

  if (loading) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.brand600} />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Package size={64} color={colors.slate300} style={{ marginBottom: 16 }} />
        <Text style={{ fontFamily: fonts.bold, fontSize: 18, color: colors.slate800 }}>Order not found</Text>
        <Pressable onPress={() => router.replace("/orders")} style={{ marginTop: 16 }}>
          <Text style={{ fontFamily: fonts.bold, color: colors.brand600 }}>Back to my orders</Text>
        </Pressable>
      </View>
    );
  }

  const pay = getPaymentDisplay(order);
  const PayIcon = pay.icon;
  // An invoice only exists once the money is paid (or the order is Cash on Delivery): not while payment is pending / verifying / failed.
  const invoiceAllowed = pay.kind === "cod" || pay.tone === "success" || pay.statusLabel === "Refunded";
  const cleanWhatsappDigits = String(supportWhatsapp).replace(/\D/g, "");
  const whatsappPhone = cleanWhatsappDigits.length === 10 ? `91${cleanWhatsappDigits}` : cleanWhatsappDigits;
  const whatsappSupportUrl = whatsappPhone ? `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(`Hi Admin, my payment for Order #${order?.orderId} of ₹${order?.pricing?.total} was rejected. UTR: ${order?.utrNumber || "N/A"}. Please help verify.`)}` : "";
  const hasReturn = returnDetails && returnDetails.returnStatus && returnDetails.returnStatus !== "none";
  const delivered = status === "delivered" || order?.status === "delivered" || order?.workflowStatus === "DELIVERED";
  const rs = returnDetails?.returnStatus;
  const reverseAwb = order?.shiprocket?.reverseAwb || returnDetails?.shiprocket?.reverseAwb;
  const reverseCourier = order?.shiprocket?.reverseCourierName || returnDetails?.shiprocket?.reverseCourierName || "Delhivery / Ecom Express";

  const finalStatus = status === "delivered" || status === "cancelled";
  const statusLine = orderStatusLine(order, { awaitingPayment: isAwaitingOnlinePayment });
  const tone = STATUS_TONE[statusLine.tone] || STATUS_TONE.blue;
  const StatusIcon = { check: Check, x: X, clock: Clock, truck: Truck, package: Package }[statusLine.icon] || Check;
  const payAttention = order.paymentMode === "UPI_QR" && ["AWAITING_VERIFICATION", "CREATED", "REJECTED"].includes(order.paymentStatus) && status !== "cancelled";
  const addr = order.address || {};
  const receiverName = addr.receiverName || addr.name || "";
  const receiverPhone = addr.receiverPhone || addr.phone || "";
  const addressType = String(addr.type || "Home");
  const addressLine = [addr.address, addr.landmark, addr.city, addr.state, addr.pincode].filter(Boolean).join(", ") || "Address not available";
  const deliverVerb = status === "delivered" ? "Delivered to" : status === "cancelled" ? "Was to be delivered to" : "Delivering to";
  const deliverySub = receiverName ? `${deliverVerb} ${receiverName} at ${addressType.toLowerCase()}` : addressType;
  const pricing = order.pricing || {};
  const priceSub = pay.tone === "success" || (pay.kind === "cod" && status === "delivered") ? `Paid ₹${pricing.total ?? 0} by ${pay.methodLabel}` : `₹${pricing.total ?? 0} · ${pay.methodLabel}`;
  const openProduct = (item) => {
    const pid = String(item.product?._id || (typeof item.product === "string" ? item.product : "") || "");
    if (pid) router.push(`/product/${pid}`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={goBack} hitSlop={10} style={{ padding: 6, marginLeft: -6 }} accessibilityLabel="Back">
          <ArrowLeft size={24} color={colors.slate800} />
        </Pressable>
        <Text style={{ flex: 1, marginLeft: 10, fontFamily: fonts.bold, fontSize: 17, color: colors.slate800 }}>Order Details</Text>
        <Pressable onPress={() => setShowHelp(true)} accessibilityLabel="Help" style={styles.helpBtn}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 }}>Help</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 96 }}>
        {isAwaitingOnlinePayment && (
          <View style={[styles.card, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A", padding: 20 }]}>
            <View style={{ gap: 16 }}>
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#F59E0B" }} />
                  <Text style={{ fontFamily: fonts.black, fontSize: 14, color: "#78350F" }}>{paymentExpired ? "PAYMENT WINDOW EXPIRED" : "PAYMENT PENDING"}</Text>
                  {paymentTimeLeft && !paymentExpired && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: "#FEF3C7", borderWidth: 1, borderColor: "#FCD34D" }}>
                      <Clock size={12} color="#78350F" />
                      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#78350F" }}>Expires in {paymentTimeLeft}</Text>
                    </View>
                  )}
                </View>
                <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: "#92400E", lineHeight: 18 }}>
                  {paymentExpired ? "The 15-minute payment window has expired. Reserved items will be released." : getCodAdvance(order)?.pending ? `Pay the ₹${getCodAdvance(order).amount} advance to place this Cash on Delivery order. ₹${getCodAdvance(order).cashDue} is paid on delivery. The advance is not refundable if you cancel or do not take the delivery.` : `Complete your payment of ₹${order.pricing?.total || order.total || 0} to proceed with this order.`}
                </Text>
              </View>
              {!paymentExpired && (
                <Pressable onPress={handleRetryPayment} disabled={paying} style={[styles.payNow, paying && { opacity: 0.6 }]}>
                  {paying ? <ActivityIndicator size="small" color="#fff" /> : null}
                  <Text style={{ fontFamily: fonts.black, fontSize: 12, color: "#fff", letterSpacing: 0.6 }}>PAY NOW</Text>
                  <ArrowRight size={14} color="#fff" />
                </Pressable>
              )}
            </View>
          </View>
        )}

        {isAwaitingOnlinePayment && (
          <Card style={{ padding: 20, flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
            <View style={{ width: 40, height: 40, borderRadius: 16, backgroundColor: "#FFFBEB", alignItems: "center", justifyContent: "center" }}>
              <Truck size={20} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 }}>{order.fulfillmentType === "SHIPROCKET" ? "Courier Shipment on Hold" : "Order Dispatch on Hold"}</Text>
              <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 4, lineHeight: 18 }}>
                Awaiting payment. Complete payment to dispatch your {order.fulfillmentType === "SHIPROCKET" ? "shipment via Courier" : "order"}.
              </Text>
            </View>
          </Card>
        )}

        {/* the product(s): photo + name */}
        <View style={{ gap: 12 }}>
          {order.items.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <Pressable onPress={() => openProduct(item)} style={styles.itemImg}>
                <Image source={{ uri: applyCloudinaryTransform(item.image) }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text onPress={() => openProduct(item)} style={styles.itemName} numberOfLines={2}>{item.name}</Text>
                <Text style={styles.itemMeta} numberOfLines={1}>{[item.variantName, `Qty: ${item.quantity}`].filter(Boolean).join("  ·  ")}</Text>
                {delivered && (
                  <Pressable
                    onPress={() => {
                      const pid = String(item.product?._id || (typeof item.product === "string" ? item.product : "") || item._id || "");
                      setReviewProduct({ ...item, productId: pid, name: item.name || item.product?.title || "Product", image: item.image || item.product?.image || item.product?.images?.[0] });
                    }}
                    style={styles.rateBtn}
                  >
                    <Star size={11} color="#F59E0B" fill="#F59E0B" />
                    <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#92400E" }}>{reviewedIds.includes(String(item.product?._id || item.product || item.id)) ? "Reviewed" : "Rate & Review"}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))}
        </View>

        {/* order id + copy */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text selectable style={{ fontFamily: fonts.regular, fontSize: 12.5, color: colors.slate500 }}>Order #{order.orderId}</Text>
          <Pressable onPress={() => copyOrderId(order.orderId)} hitSlop={10} accessibilityLabel="Copy order ID" style={{ padding: 2 }}>
            {copiedId ? <Check size={14} color="#047857" /> : <Copy size={14} color="#1D4ED8" />}
          </Pressable>
        </View>

        {/* status: closed box; open it for the one-line detail + "See all updates" */}
        <View style={styles.box}>
          <Pressable onPress={() => setStatusOpen((o) => !o)} accessibilityRole="button" accessibilityLabel="Order status" style={styles.statusHead}>
            <View style={[styles.tick, { backgroundColor: tone.bg }]}>
              <StatusIcon size={14} color="#fff" strokeWidth={3} />
            </View>
            <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 16, color: tone.fg }}>{statusLine.label}</Text>
            {statusOpen ? <ChevronUp size={20} color={colors.slate500} /> : <ChevronDown size={20} color={colors.slate500} />}
          </Pressable>
          {statusOpen && (
            <View style={styles.statusBody}>
              {!finalStatus && !isAwaitingOnlinePayment && (
                <Text style={{ fontFamily: fonts.regular, fontSize: 13, color: colors.slate600, marginBottom: 12 }}>
                  {status === "pending" && !isShiprocketOrder ? "Waiting for the seller to confirm" : `${isShiprocketOrder ? "Expected delivery" : "Arriving by"}  ${estimatedArrival.arrivalTimeText}${!isShiprocketOrder && estimatedArrival.arrivingInText && estimatedArrival.arrivingInText !== "--" ? `  ·  ${estimatedArrival.arrivingInText}` : ""}`}
                </Text>
              )}
              <Pressable onPress={() => router.push(`/order-updates/${encodeURIComponent(order.orderId)}`)} accessibilityRole="link" hitSlop={6}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#2563EB" }}>See all updates</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* live helpers while the order is on its way */}
        {!isAwaitingOnlinePayment && !finalStatus && order.fulfillmentType !== "SHIPROCKET" && <DeliveryOtpDisplay orderId={order?.orderId || orderId} checkoutGroupId={order?.checkoutGroupId || orderId} initialOtp={order?.deliveryOtp || order?.handoffOtp || (handoffOtp ? { code: handoffOtp } : null)} />}
        {!isAwaitingOnlinePayment && !finalStatus && order.fulfillmentType === "SHIPROCKET" && order.shiprocket?.awb && (
          <Card style={{ padding: 20, gap: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                <View style={{ width: 40, height: 40, borderRadius: 16, backgroundColor: "#EFF6FF", alignItems: "center", justifyContent: "center" }}>
                  <Truck size={20} color="#2563EB" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>Shipment Details</Text>
                  {order.shiprocket?.courierName ? <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, marginTop: 2 }}>{order.shiprocket.courierName}</Text> : null}
                </View>
              </View>
              {order.shiprocket?.statusLabel ? (
                <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: order.shiprocket.currentStatus === "DELIVERED" ? "#D1FAE5" : order.shiprocket.currentStatus === "OUT_FOR_DELIVERY" ? "#F3E8FF" : order.shiprocket.currentStatus === "IN_TRANSIT" ? "#DBEAFE" : "#FEF3C7" }}>
                  <Text style={{ fontFamily: fonts.black, fontSize: 10, letterSpacing: 0.8, color: order.shiprocket.currentStatus === "DELIVERED" ? "#065F46" : order.shiprocket.currentStatus === "OUT_FOR_DELIVERY" ? "#6B21A8" : order.shiprocket.currentStatus === "IN_TRANSIT" ? "#1E40AF" : "#92400E" }}>{String(order.shiprocket.statusLabel).toUpperCase()}</Text>
                </View>
              ) : null}
            </View>

            {order.shiprocket.simulated ? (
              <Text style={{ paddingVertical: 10, backgroundColor: "#FDF4FF", color: "#A21CAF", borderRadius: 16, fontFamily: fonts.bold, fontSize: 11, textAlign: "center" }}>Test shipment: no real courier is carrying this order</Text>
            ) : (
              <Pressable onPress={() => Linking.openURL(order.shiprocket.trackingUrl || `https://shiprocket.co/tracking/${order.shiprocket.awb}`).catch(() => {})} style={{ paddingVertical: 10, backgroundColor: "#EFF6FF", borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#1D4ED8" }}>Track Package</Text>
                <ArrowRight size={13} color="#1D4ED8" />
              </Pressable>
            )}

            {Array.isArray(order.shiprocket?.history) && order.shiprocket.history.length > 0 && (
              <View style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.slate100, gap: 8 }}>
                <Text style={styles.tiny}>SHIPMENT TRACKING UPDATES</Text>
                <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled contentContainerStyle={{ gap: 8 }}>
                  {order.shiprocket.history.slice().reverse().map((ev, i) => (
                    <View key={i} style={{ backgroundColor: colors.slate50, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(241,245,249,0.8)", flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 12, color: colors.slate800 }}>
                        {ev.status}
                        {ev.location ? <Text style={{ fontFamily: fonts.regular, color: colors.slate500 }}> • {ev.location}</Text> : null}
                      </Text>
                      <Text style={{ fontFamily: fonts.regular, fontSize: 10, color: colors.slate400 }}>{new Date(ev.timestamp).toLocaleDateString([], { month: "short", day: "numeric" })}</Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
          </Card>
        )}
        {order.deliveryBoy && order.fulfillmentType !== "SHIPROCKET" && status !== "delivered" && status !== "cancelled" && (
          <Card style={{ padding: 20, flexDirection: "row", alignItems: "center", gap: 16 }}>
            <View>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.slate100, overflow: "hidden", borderWidth: 2, borderColor: "#fff" }}>
                <Image source={{ uri: "https://images.unsplash.com/photo-1633332755192-727a05c4013d?w=100&auto=format&fit=crop&q=60" }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              </View>
              <View style={{ position: "absolute", bottom: -4, right: -4, backgroundColor: "#22C55E", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: "#fff" }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 9, color: "#fff" }}>4.8 ★</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.primary, letterSpacing: 0.8, marginBottom: 4 }}>YOUR COURIER</Text>
              <Text style={{ fontFamily: fonts.bold, fontSize: 18, color: colors.slate900 }}>{order.deliveryBoy?.name || "Delivery Partner"}</Text>
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, marginTop: 2 }}>On the way to you</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable onPress={() => Linking.openURL(`sms:${order.deliveryBoy?.phone || ""}`).catch(() => {})} style={styles.roundBtn} accessibilityLabel="Message">
                <MessageSquare size={18} color={colors.primary} />
              </Pressable>
              <Pressable onPress={() => Linking.openURL(`tel:${order.deliveryBoy?.phone || ""}`).catch(() => {})} style={styles.roundBtn} accessibilityLabel="Call">
                <Phone size={18} color={colors.primary} />
              </Pressable>
            </View>
          </Card>
        )}
        {!finalStatus && order.fulfillmentType !== "SHIPROCKET" && (
          <Card style={{ padding: 20, flexDirection: "row", alignItems: "flex-start", gap: 16 }}>
            <View style={styles.bigIcon}>
              <Store size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.primary, letterSpacing: 0.8, marginBottom: 4 }}>PICKUP LOCATION</Text>
              <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.slate900, marginBottom: 4 }}>{order.seller?.shopName || "Store Location"}</Text>
              <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.slate500, lineHeight: 21 }}>{order.seller?.address || "Address not available"}</Text>
            </View>
            <Pressable onPress={handleOpenInMaps} style={[styles.roundBtn, { backgroundColor: colors.slate100, borderColor: colors.slate100 }]} accessibilityLabel="Open in Maps">
              <Navigation2 size={18} color={colors.slate700} />
            </Pressable>
          </Card>
        )}

        {/* banner set by admin (16:9) */}
        <OrderBanner horizontalPadding={16} />

        {/* delivery details */}
        <Section title="Delivery details" subtitle={deliverySub} open={deliveryOpen} onToggle={() => setDeliveryOpen((o) => !o)}>
          <View style={styles.detailBox}>
            <View style={styles.detailRow}>
              <HomeIcon size={18} color={colors.slate700} />
              <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 13.5, color: colors.slate800, lineHeight: 20 }}>
                <Text style={{ fontFamily: fonts.bold }}>{addressType}  </Text>
                {addressLine}
              </Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <User size={18} color={colors.slate700} />
              <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 13.5, color: colors.slate800 }}>
                <Text style={{ fontFamily: fonts.bold }}>{receiverName || "—"}</Text>
                {receiverPhone ? `  ${receiverPhone}` : ""}
              </Text>
            </View>
          </View>
        </Section>

        {order.kitAddons && order.kitAddons.length > 0 && (
          <Card style={{ padding: 20 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <Package size={18} color="#FB923C" />
              <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.slate800 }}>Add-On Items</Text>
            </View>
            <View style={{ gap: 12 }}>
              {order.kitAddons.map((addon, idx) => (
                <View key={idx} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, backgroundColor: "rgba(255,247,237,0.5)", borderWidth: 1, borderColor: "#FFEDD5" }}>
                  <View style={{ width: 48, height: 48, backgroundColor: "#fff", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#FFEDD5", alignItems: "center", justifyContent: "center" }}>
                    {addon.image ? <Image source={{ uri: addon.image }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Package size={16} color="#FDBA74" />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 }} numberOfLines={1}>{addon.name}</Text>
                    <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 }}>
                      {addon.unit} · Qty: {addon.quantity}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.slate900 }}>₹{addon.subtotal || addon.quantity * addon.price}</Text>
                </View>
              ))}
            </View>
          </Card>
        )}

        {/* price details: bill, paid by, invoice */}
        <Section title="Price details" subtitle={priceSub} open={priceOpen || payAttention} onToggle={() => setPriceOpen((o) => !o)}>
          <View style={styles.detailBox}>
            <View style={{ gap: 10 }}>
              <View style={styles.billRow}>
                <Text style={styles.billLabel}>Item total</Text>
                <Text style={styles.billValue}>₹{pricing.subtotal ?? 0}</Text>
              </View>
              <View style={styles.billRow}>
                <Text style={styles.billLabel}>Delivery fee</Text>
                <Text style={[styles.billValue, pricing.deliveryFee === 0 && { color: colors.brand600, fontFamily: fonts.bold }]}>{pricing.deliveryFee === 0 ? "FREE" : `₹${pricing.deliveryFee ?? 0}`}</Text>
              </View>
              {pricing.codFee > 0 && (
                <View style={styles.billRow}>
                  <Text style={styles.billLabel}>COD fee</Text>
                  <Text style={styles.billValue}>₹{pricing.codFee}</Text>
                </View>
              )}
              {pricing.tip > 0 && (
                <View style={styles.billRow}>
                  <Text style={styles.billLabel}>Tip</Text>
                  <Text style={styles.billValue}>₹{pricing.tip}</Text>
                </View>
              )}
              {pricing.discount > 0 && (
                <View style={styles.billRow}>
                  <Text style={styles.billLabel}>Discount</Text>
                  <Text style={[styles.billValue, { color: "#16A34A" }]}>-₹{pricing.discount}</Text>
                </View>
              )}
              <View style={styles.totalRow}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.slate900 }}>Total amount</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.slate900 }}>₹{pricing.total ?? 0}</Text>
              </View>
              {getCodAdvance(order) && (
                <>
                  <View style={styles.billRow}>
                    <Text style={styles.billLabel}>{COD_ADVANCE_LABEL[getCodAdvance(order).status]}</Text>
                    <Text style={styles.billValue}>₹{getCodAdvance(order).amount}</Text>
                  </View>
                  {status !== "cancelled" && (
                    <View style={styles.billRow}>
                      <Text style={styles.billLabel}>Cash on delivery</Text>
                      <Text style={styles.billValue}>₹{getCodAdvance(order).cashDue}</Text>
                    </View>
                  )}
                </>
              )}
            </View>

          <View style={{ marginTop: 16, backgroundColor: colors.slate50, borderRadius: 16, padding: 14, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: pay.iconBg }}>
                  <PayIcon size={19} color={pay.iconColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tiny}>PAID VIA</Text>
                  <Text style={{ fontFamily: fonts.extrabold, fontSize: 14, color: colors.slate900 }}>{pay.methodLabel}</Text>
                  {pay.showUtr && order.utrNumber ? <Text style={{ fontFamily: fonts.regular, fontSize: 10, color: colors.slate400, marginTop: 2 }} numberOfLines={1}>UTR {order.utrNumber}</Text> : null}
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, backgroundColor: pay.badgeBg, borderColor: pay.badgeBorder }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: pay.dot }} />
                <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: pay.badgeText }}>{pay.statusLabel}</Text>
              </View>
            </View>

            {order.paymentMode === "UPI_QR" && (
              <View style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: "rgba(226,232,240,0.6)", gap: 10 }}>
                {(order.paymentStatus === "AWAITING_VERIFICATION" || order.paymentStatus === "CREATED") && order.utrNumber && (
                  <View style={[styles.note, { backgroundColor: "rgba(255,251,235,0.7)", borderColor: "rgba(253,230,138,0.8)" }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#78350F" }}>Verifying your payment</Text>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.slate900, backgroundColor: "#fff", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: "#FDE68A", overflow: "hidden" }}>UTR {order.utrNumber}</Text>
                    </View>
                    {order.upiApprovalExpiresAt ? (
                      <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: "#92400E", lineHeight: 16 }}>
                        Order cancels if not verified by <Text style={{ fontFamily: fonts.bold }}>{dateTimeIn(order.upiApprovalExpiresAt)}</Text>.
                      </Text>
                    ) : null}
                    <Pressable onPress={() => openUtr(order.utrNumber)}>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#78350F", textDecorationLine: "underline" }}>Need to update UTR?</Text>
                    </Pressable>
                  </View>
                )}

                {(order.paymentStatus === "AWAITING_VERIFICATION" || order.paymentStatus === "CREATED") && !order.utrNumber && (
                  <View style={[styles.note, { backgroundColor: "rgba(239,246,255,0.7)", borderColor: "rgba(191,219,254,0.8)" }]}>
                    <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: "#1E3A8A", lineHeight: 16 }}>
                      Please scan the UPI QR code or pay via your UPI app, then submit the 12-digit UTR to confirm your order.
                      {order.upiApprovalExpiresAt ? (
                        <>
                          {" "}Your order is held until <Text style={{ fontFamily: fonts.bold }}>{dateTimeIn(order.upiApprovalExpiresAt)}</Text>; after that it is cancelled.
                        </>
                      ) : null}
                    </Text>
                    <Pressable onPress={() => openUtr("")} style={styles.payQr}>
                      <QrCode size={16} color="#fff" />
                      <Text style={{ fontFamily: fonts.black, fontSize: 12, color: "#fff", letterSpacing: 0.6 }}>PAY VIA UPI QR / SUBMIT UTR</Text>
                    </Pressable>
                  </View>
                )}

                {order.paymentStatus === "REJECTED" && (
                  <View style={[styles.note, { backgroundColor: "#FFF1F2", borderColor: "#FECDD3", gap: 10 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <AlertCircle size={15} color="#BE123C" />
                      <Text style={{ fontFamily: fonts.black, fontSize: 12, color: "#BE123C", letterSpacing: 0.6 }}>PAYMENT VERIFICATION FAILED</Text>
                    </View>
                    {order.paymentRejectedReason ? (
                      <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: "#E11D48" }}>
                        <Text style={{ fontFamily: fonts.bold }}>Reason:</Text> {order.paymentRejectedReason}
                      </Text>
                    ) : null}
                    {order.utrNumber ? (
                      <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.slate600 }}>
                        Submitted UTR: <Text style={{ fontFamily: fonts.bold }}>{order.utrNumber}</Text>
                      </Text>
                    ) : null}
                    <View style={{ gap: 8, paddingTop: 4 }}>
                      {whatsappSupportUrl ? (
                        <Pressable onPress={() => Linking.openURL(whatsappSupportUrl).catch(() => {})} style={[styles.payQr, { marginTop: 0 }]}>
                          <MessageCircle size={15} color="#fff" />
                          <Text style={{ fontFamily: fonts.black, fontSize: 11, color: "#fff", letterSpacing: 0.6 }}>CHAT ON WHATSAPP</Text>
                        </Pressable>
                      ) : null}
                      <Pressable onPress={() => openUtr(order.utrNumber || "")} style={{ paddingVertical: 10, paddingHorizontal: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: "#FDA4AF", borderRadius: 12, alignItems: "center" }}>
                        <Text style={{ fontFamily: fonts.black, fontSize: 11, color: "#BE123C", letterSpacing: 0.6 }}>RE-ENTER UTR</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>

            {invoiceAllowed && (
              <Pressable onPress={() => setShowInvoice(true)} accessibilityRole="button" style={styles.invoiceBtn}>
                <Download size={18} color={colors.slate800} />
                <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 }}>Download Invoice</Text>
              </Pressable>
            )}
          </View>
        </Section>

        {(canRequestReturn() || hasReturn) && (
          <Card style={{ padding: 20 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.slate800 }}>Return & Refund</Text>
              {canRequestReturn() && returnCountdown !== 0 && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "#FFFBEB", borderRadius: 999, borderWidth: 1, borderColor: "#FDE68A" }}>
                  <Clock size={12} color="#B45309" />
                  <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#B45309" }}>Ends in {returnCountdown}</Text>
                </View>
              )}
            </View>

            {hasReturn ? (
              <View style={{ gap: 16 }}>
                <ReturnProgressTracker returnStatus={rs} />

                {rs === "return_pickup_assigned" &&
                  (isShiprocketOrder ? (
                    <View style={[styles.stage, { backgroundColor: "#F0F9FF", borderColor: "#E0F2FE" }]}>
                      <StageHead icon={<Truck size={16} color="#0284C7" />} bg="#E0F2FE" title="Courier Reverse Pickup Scheduled" titleColor="#0C4A6E" sub={`Shiprocket Return Partner: ${reverseCourier}`} subColor="#0369A1" />
                      <View style={styles.stageBody}>
                        <Text style={styles.stageLine}>
                          Reverse AWB: <Text style={{ fontFamily: fonts.bold, color: colors.slate900 }}>{reverseAwb || "AWB Generating"}</Text>
                        </Text>
                        <Text style={styles.stageNote}>Please pack the item securely in original packaging. The courier executive will collect it from your doorstep.</Text>
                      </View>
                    </View>
                  ) : (
                    <View style={[styles.stage, { backgroundColor: colors.brand50, borderColor: colors.brand100 }]}>
                      <StageHead icon={<Truck size={16} color={colors.brand600} />} bg={colors.brand100} title="Return Pickup Assigned" titleColor={colors.brand900} />
                      <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.brand700, marginBottom: 12, marginLeft: 44 }}>A delivery partner is coming to collect your return. Please share this OTP when they arrive:</Text>
                      <View style={{ marginLeft: 44, flexDirection: "row", gap: 8 }}>
                        {handoffOtp ? (
                          String(handoffOtp).split("").map((digit, i) => (
                            <View key={i} style={{ height: 40, width: 32, backgroundColor: "#fff", borderWidth: 2, borderColor: colors.brand200, borderRadius: 8, alignItems: "center", justifyContent: "center" }}>
                              <Text style={{ fontFamily: fonts.black, fontSize: 18, color: colors.brand700 }}>{digit}</Text>
                            </View>
                          ))
                        ) : (
                          <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate400, fontStyle: "italic" }}>Waiting for rider to request OTP...</Text>
                        )}
                      </View>
                    </View>
                  ))}

                {rs === "return_in_transit" && (
                  <View style={[styles.stage, { backgroundColor: "#F0F9FF", borderColor: "#E0F2FE" }]}>
                    <StageHead icon={<Truck size={16} color="#0284C7" />} bg="#E0F2FE" title="Return Package In Transit" titleColor="#0C4A6E" sub={isShiprocketOrder ? `Courier Partner: ${reverseCourier}` : "Local Delivery Partner"} subColor="#0369A1" />
                    <View style={styles.stageBody}>
                      {reverseAwb ? (
                        <Text style={styles.stageLine}>
                          Reverse AWB: <Text style={{ fontFamily: fonts.bold, color: colors.slate900 }}>{reverseAwb}</Text>
                        </Text>
                      ) : null}
                      <Text style={styles.stageNote}>{isShiprocketOrder ? "Your returned item has been collected and is safely on its way to the seller hub." : "Package picked up and returning to seller store."}</Text>
                    </View>
                  </View>
                )}

                {rs === "returned" && (
                  <View style={[styles.stage, { backgroundColor: "#ECFDF5", borderColor: "#D1FAE5" }]}>
                    <StageHead icon={<CheckCircle size={16} color="#059669" />} bg="#D1FAE5" title="Package Delivered to Seller" titleColor="#064E3B" sub="Quality check and refund inspection in progress" subColor="#047857" />
                    <View style={styles.stageBody}>
                      {reverseAwb ? (
                        <Text style={styles.stageLine}>
                          Reverse AWB: <Text style={{ fontFamily: fonts.bold, color: colors.slate900 }}>{reverseAwb}</Text>
                        </Text>
                      ) : null}
                      <Text style={styles.stageNote}>The seller has received your returned package and will inspect it within {returnDetails?.qc?.policy?.dueHours || 48} hours. Your refund is processed right after. If the seller does not inspect it in time, your refund is approved automatically.</Text>
                    </View>
                  </View>
                )}

                {rs === "qc_passed" && (
                  <View style={[styles.stage, { backgroundColor: "#F0FDFA", borderColor: "#CCFBF1" }]}>
                    <StageHead icon={<CheckCircle size={16} color="#0D9488" />} bg="#CCFBF1" title={returnDetails.returnQcAutoPassed ? "Return Approved" : "Quality Check Passed"} titleColor="#134E4A" sub={returnDetails.returnQcAutoPassed ? "Your return was approved automatically. Your refund is being processed..." : "The returned item passed quality check. Your refund is being processed..."} subColor="#0F766E" />
                  </View>
                )}

                {rs === "qc_failed" && (
                  <View style={[styles.stage, { backgroundColor: "#FFF1F2", borderColor: "#FFE4E6" }]}>
                    <StageHead icon={<AlertCircle size={16} color="#E11D48" />} bg="#FFE4E6" title="Quality Check Failed" titleColor="#881337" sub={returnDetails.returnQcNote || "Item did not match acceptable return conditions."} subColor="#BE123C" />
                    {Array.isArray(returnDetails.returnQcEvidenceImages) && returnDetails.returnQcEvidenceImages.length > 0 && (
                      <View style={{ marginTop: 12, marginLeft: 44 }}>
                        <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#9F1239", marginBottom: 4 }}>Seller's photos</Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                          {returnDetails.returnQcEvidenceImages.map((url, i) => (
                            <Pressable key={url + i} onPress={() => Linking.openURL(url).catch(() => {})}>
                              <Image source={{ uri: url }} style={{ height: 56, width: 56, borderRadius: 8, borderWidth: 1, borderColor: "#FECDD3" }} contentFit="cover" />
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}
                    {(() => {
                      const dispute = getDisputeInfo(returnDetails);
                      if (!dispute) return null;
                      const endsAt = returnDetails?.qc?.disputeWindowEndsAt ? new Date(returnDetails.qc.disputeWindowEndsAt) : null;
                      return (
                        <View style={{ marginTop: 12, marginLeft: 44, gap: 8 }}>
                          {dispute.status === "window" && (
                            <>
                              <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: "#9F1239" }}>
                                Think this is wrong? You can raise a dispute until <Text style={{ fontFamily: fonts.bold }}>{endsAt ? dateTimeIn(endsAt) : "the deadline"}</Text>.
                              </Text>
                              <Pressable onPress={() => setShowDispute(true)} style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, backgroundColor: "#E11D48", alignSelf: "flex-start" }}>
                                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#fff" }}>Raise a dispute</Text>
                              </Pressable>
                            </>
                          )}
                          {dispute.status === "open" && <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#B45309", backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FEF3C7", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, overflow: "hidden" }}>Your dispute is with our team. We will update you here.</Text>}
                          {dispute.status === "upheld" && (
                            <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate700, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, overflow: "hidden" }}>
                              We reviewed your dispute and the quality check result stands.
                              {returnDetails.returnDispute?.resolutionNote ? " " + returnDetails.returnDispute.resolutionNote : ""}
                            </Text>
                          )}
                          {dispute.status === "closed" && <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 }}>The time to dispute this result is over.</Text>}
                        </View>
                      );
                    })()}
                  </View>
                )}

                {rs === "return_rejected" && (
                  <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: "#E11D48", backgroundColor: "#FFF1F2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#FFE4E6", overflow: "hidden" }}>
                    Return request rejected: {returnDetails.returnRejectedReason || "No reason provided"}
                  </Text>
                )}

                {returnDetails.returnRefundAmount > 0 && rs === "refund_completed" && (
                  <View style={{ backgroundColor: colors.brand50, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.brand100 }}>
                    <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.brand800, letterSpacing: 0.8, marginBottom: 4 }}>REFUND SUCCESSFUL</Text>
                    <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.brand700, lineHeight: 21 }}>
                      ₹{returnDetails.returnRefundAmount} has been credited to your wallet. You can send it to your bank account or UPI from the{" "}
                      <Text onPress={() => router.push("/wallet")} style={{ fontFamily: fonts.bold, textDecorationLine: "underline" }}>Wallet page</Text>.
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.slate500, marginBottom: 16, backgroundColor: colors.slate50, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden", lineHeight: 21 }}>
                You can request a return within {returnWindowLabel} of delivery. Select every item you want to return in one request: only one return request can be made for an order.
              </Text>
            )}

            {canRequestReturn() && (
              <Pressable onPress={() => setShowReturnModal(true)} style={{ paddingVertical: 16, borderRadius: 16, backgroundColor: colors.slate900, alignItems: "center", marginTop: hasReturn ? 16 : 0 }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#fff" }}>Request Return</Text>
              </Pressable>
            )}
          </Card>
        )}

        {/* The seller said "no return" for some product (Add Product > Return = No): say it plainly after delivery, with the seller's note. */}
        {order.status === "delivered" && !hasReturn && Array.isArray(order.items) && order.items.some((i) => i.isReturnable === false || i.product?.isReturnable === false) && (
          <Card style={{ padding: 20 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.slate800, marginBottom: 10 }}>Return & Refund</Text>
            {order.items
              .filter((i) => i.isReturnable === false || i.product?.isReturnable === false)
              .map((i, idx) => (
                <View key={idx} style={{ marginTop: idx ? 10 : 0, padding: 12, borderRadius: 12, backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FECDD3" }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: "#9F1239" }} numberOfLines={2}>{i.name || i.product?.name}</Text>
                  <Text style={{ marginTop: 2, fontFamily: fonts.bold, fontSize: 13, color: "#E11D48" }}>No return available</Text>
                  {(i.returnPolicyNote || i.product?.returnPolicyNote) ? (
                    <Text style={{ marginTop: 4, fontFamily: fonts.medium, fontSize: 12, color: "#9F1239" }}>{i.returnPolicyNote || i.product?.returnPolicyNote}</Text>
                  ) : null}
                </View>
              ))}
          </Card>
        )}

        <OrderProductsForYou order={order} horizontalPadding={16} />
      </ScrollView>

      <InvoiceModal isOpen={showInvoice} onClose={() => setShowInvoice(false)} order={order} />
      <HelpModal isOpen={showHelp} onClose={() => setShowHelp(false)} />
      {showDispute && <DisputeModal visible onClose={() => !submittingDispute && setShowDispute(false)} onSubmit={handleDisputeSubmit} submitting={submittingDispute} />}
      {showReturnModal && <ReturnRequestModal visible order={order} onClose={() => !requestingReturn && setShowReturnModal(false)} onSubmit={handleReturnSubmit} submitting={requestingReturn} />}
      {reviewProduct && <ReviewSubmissionModal isOpen onClose={() => setReviewProduct(null)} product={reviewProduct} onReviewSubmitted={(pid) => setReviewedIds((prev) => [...prev, pid])} />}
      {utrOpen && <OrderUtrModal key={`${utrInitial}`} visible order={order} upiId={upiId} upiDisplayName={upiDisplayName} initialUtr={utrInitial} onClose={() => !submittingUtr && setUtrOpen(false)} onSubmit={handleUtrSubmit} submitting={submittingUtr} />}
      <RazorpayCheckout visible={Boolean(rzp)} options={rzp?.options} onSuccess={onRzpSuccess} onFailed={onRzpFailed} onDismiss={onRzpDismiss} />
    </View>
  );
}

// Flipkart style closed/open block: title (+ one line summary while closed) and a small arrow button.
function Section({ title, subtitle, open, onToggle, children }) {
  return (
    <View>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={title} style={styles.sectionHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.slate900 }}>{title}</Text>
          {!open && subtitle ? <Text numberOfLines={1} style={{ marginTop: 2, fontFamily: fonts.regular, fontSize: 13, color: colors.slate500 }}>{subtitle}</Text> : null}
        </View>
        <View style={styles.chev}>{open ? <ChevronUp size={18} color={colors.slate600} /> : <ChevronDown size={18} color={colors.slate600} />}</View>
      </Pressable>
      {open ? <View style={{ marginTop: 12 }}>{children}</View> : null}
    </View>
  );
}

function StageHead({ icon, bg, title, titleColor, sub, subColor }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 }}>
      <View style={{ height: 32, width: 32, borderRadius: 16, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: titleColor }}>{title}</Text>
        {sub ? <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: subColor }}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F8FAFC" },
  helpBtn: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: colors.slate300, backgroundColor: "#fff" },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  itemImg: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  itemName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate900, lineHeight: 19 },
  itemMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12.5, color: colors.slate500 },
  box: { borderWidth: 1, borderColor: colors.slate200, borderRadius: 14, backgroundColor: "#fff" },
  statusHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  tick: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  statusBody: { borderTopWidth: 1, borderTopColor: colors.slate100, paddingHorizontal: 14, paddingVertical: 14 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  chev: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  detailBox: { borderWidth: 1, borderColor: colors.slate100, borderRadius: 14, backgroundColor: colors.slate50, padding: 14, gap: 14 },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  detailDivider: { height: 1, backgroundColor: colors.slate200 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: colors.slate300, borderStyle: "dashed", marginTop: 4, paddingTop: 12 },
  invoiceBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200 },
  header: { backgroundColor: "#fff", paddingHorizontal: 16, paddingBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  card: { backgroundColor: "#fff", borderRadius: 24, borderWidth: 1, borderColor: colors.slate100, shadowColor: "#0F172A", shadowOpacity: 0.05, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  tiny: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, letterSpacing: 1.4 },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  payNow: { backgroundColor: "#000", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, alignSelf: "flex-start" },
  roundBtn: { height: 40, width: 40, borderRadius: 20, backgroundColor: colors.brand50, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.brand100 },
  bigIcon: { height: 48, width: 48, borderRadius: 16, backgroundColor: colors.brand50, alignItems: "center", justifyContent: "center" },
  rateBtn: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A" },
  billRow: { flexDirection: "row", justifyContent: "space-between" },
  billLabel: { fontFamily: fonts.regular, fontSize: 14, color: colors.slate600 },
  billValue: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate600 },
  note: { padding: 12, borderRadius: 12, borderWidth: 1, gap: 8 },
  payQr: { marginTop: 4, paddingVertical: 10, backgroundColor: "#059669", borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  actionBtn: { flex: 1, paddingVertical: 14, borderRadius: 16, backgroundColor: "#fff", borderWidth: 2, borderColor: colors.slate200, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  actionText: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate700 },
  stage: { borderRadius: 16, padding: 16, borderWidth: 1 },
  stageBody: { marginLeft: 44, marginTop: 8, gap: 4 },
  stageLine: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate600 },
  stageNote: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500, lineHeight: 16 },
});

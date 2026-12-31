import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import LinearGradient from "react-native-linear-gradient";
import { ChevronLeft, ShieldCheck, Store, User } from "lucide-react-native";
import Page from "../components/Page";
import { Card } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import { useAuth } from "../auth/AuthContext";
import { joinOrderRoom, leaveOrderRoom, onOrderStatusUpdate } from "../realtime/orderSocket";
import { getCachedDeliveryPartnerLocation, getCurrentPositionWithCache } from "../utils/deliveryLastLocation";
import { locationProblem } from "../utils/locationProblem";
import { describeStore, storeCoords, storeNavigationUrl } from "../utils/storeLocation";
import { toast } from "../utils/toast";
import { apiMessage } from "../utils/format";
import RouteMap from "../order/RouteMap";
import DeliverySlideButton from "../order/DeliverySlideButton";
import OtpInput from "../order/OtpInput";
import ReturnPickupProofUpload from "../order/ReturnPickupProofUpload";
import { CancelledBanner, DeliveredBanner, EtaCard, ItemsCard, NavigateButton, PlaceCard, ReturnAcceptCard, Stepper, TakenByOtherBanner } from "../order/OrderParts";
import { NORMAL_STEPS, RETURN_STEPS, buildSummary, getPersistedRiderStep, getPublicStatusStage, isCashPayment } from "../order/orderLogic";
import { colors, fonts, headerGradient } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

const STAGE_LABEL = {
  normal: { 1: "Confirmed", 2: "Out for Delivery", 3: "Delivered" },
  ret: { 1: "Return Assigned", 2: "Out for Pickup", 3: "Return Received" },
};

export default function OrderDetails() {
  const { orderId: rawId } = useLocalSearchParams();
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(1);
  const [itemsExpanded, setItemsExpanded] = useState(false);
  const [actionLabel, setActionLabel] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [showDropOtpInput, setShowDropOtpInput] = useState(false);
  const [pickupProofSubmitted, setPickupProofSubmitted] = useState(false);
  const [routeStats, setRouteStats] = useState(null);
  const [clockTick, setClockTick] = useState(Date.now());
  const scrollRef = useRef(null);
  const leaveTimer = useRef(null);

  const isReturn = Boolean(order?.returnStatus && order.returnStatus !== "none");
  const toTop = () => scrollRef.current?.scrollTo?.({ y: 0, animated: true });

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [router]);

  // Load the order
  useEffect(() => {
    if (!orderId) return undefined;
    let alive = true;
    setLoading(true);
    setOrder(null);
    setShowOtpInput(false);
    setShowDropOtpInput(false);
    setPickupProofSubmitted(false);
    (async () => {
      try {
        const res = await deliveryApi.getOrderDetails(orderId);
        const ord = res.data.result;
        if (!alive) return;
        setOrder(ord);
        setStep(getPersistedRiderStep(ord));
      } catch {
        if (!alive) return;
        toast.error("Failed to fetch order details");
        router.replace("/");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [orderId, router]);

  // the seller or the admin changed this order: read it again without a spinner. Some steps move only
  // on this phone ("arrived"), so the page never goes back to an earlier step here.
  const shownId = useRef(orderId);
  shownId.current = orderId;
  useLiveRefresh(
    () => {
      if (!order || loading) return;
      const asked = orderId;
      deliveryApi
        .getOrderDetails(asked)
        .then((res) => {
          const ord = res.data?.result;
          if (!ord || shownId.current !== asked) return;
          setOrder(ord);
          setStep((current) => {
            const saved = getPersistedRiderStep(ord);
            return saved === 0 ? 0 : Math.max(current, saved);
          });
        })
        .catch(() => {});
    },
    { topics: ["activity"] },
  );

  useEffect(() => {
    const iv = setInterval(() => setClockTick(Date.now()), 30000);
    return () => {
      clearInterval(iv);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    };
  }, []);

  // Live status changes for this order
  useEffect(() => {
    if (!orderId) return undefined;
    joinOrderRoom(orderId);
    const off = onOrderStatusUpdate((payload) => {
      if (!payload) return;
      const ws = String(payload.workflowStatus || "").toUpperCase();
      const st = String(payload.status || "").toLowerCase();
      setOrder((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, ...payload, status: payload.status || (ws ? ws.toLowerCase() : prev.status), workflowStatus: payload.workflowStatus || prev.workflowStatus };
        setStep(getPersistedRiderStep(updated));
        return updated;
      });
      if (ws === "DELIVERED" || st === "delivered") toast.success("🎉 Order delivered successfully!");
      else if (ws === "CANCELLED" || st === "cancelled") toast.error("⚠️ Order has been cancelled.");
      else if (ws === "PICKUP_READY" || st === "packed") toast.info("📦 Store has packed the order! Ready for pickup.");
      else if (ws === "CONFIRMED") toast.info("✅ Order confirmed by seller.");
    });
    return () => {
      off();
      leaveOrderRoom(orderId);
    };
  }, [orderId]);

  const steps = isReturn ? RETURN_STEPS : NORMAL_STEPS;
  const publicStage = isReturn ? (step >= 5 ? 3 : step >= 3 ? 2 : 1) : getPublicStatusStage(step);
  const destinationLocation = order?.address?.location;
  const storeInfo = describeStore(order?.seller);

  const summary = useMemo(
    () =>
      buildSummary({
        order,
        isReturn,
        publicStatusStage: publicStage,
        routeStats,
        cachedRider: getCachedDeliveryPartnerLocation(30 * 60 * 1000),
        destinationLocation,
        sellerLocation: storeCoords(order?.seller),
        step,
        clockTick,
      }),
    [order, isReturn, publicStage, routeStats, destinationLocation, step, clockTick]
  );

  const wf = String(order?.workflowStatus || "").toUpperCase();
  const st = String(order?.status || "").toLowerCase();
  const isCancelled = wf === "CANCELLED" || st === "cancelled";
  const isDelivered = wf === "DELIVERED" || st === "delivered";

  const isAssignedRider = useMemo(() => {
    if (!order || !user) return false;
    if (!isReturn) return true;
    const rid = order.returnDeliveryBoy?._id || order.returnDeliveryBoy;
    return String(rid) === String(user._id || user.id);
  }, [order, user, isReturn]);
  const isReturnWaitAccept = Boolean(order && isReturn && !order.returnDeliveryBoy);
  const phase = step <= 2 ? "pickup" : "delivery";

  const handleNextStep = async () => {
    if (actionLabel) return;
    const current = steps[step - 1];
    try {
      if (isReturn) {
        // Return pickup: the button only moves the screen (1→2, 3→4); the OTP steps do the real saving
        if (step === 1) {
          setStep(2);
          toTop();
          toast.success("Mark: Arrived at customer. Upload proof to continue.");
        } else if (step === 3) {
          setStep(4);
          toTop();
          toast.success("Mark: Arrived at seller. Request OTP to complete.");
        }
        return;
      }
      setActionLabel("Getting your location...");
      let location;
      try {
        location = await getCurrentPositionWithCache({ maxCacheAgeMs: 20 * 60 * 1000, strictTimeoutMs: 12000, looseTimeoutMs: 8000 });
      } catch (geoError) {
        throw locationProblem(geoError);
      }
      setActionLabel("Saving...");
      if (step === 1) {
        const res = await deliveryApi.markArrivedAtStore(order.orderId, { lat: location.lat, lng: location.lng });
        setOrder((prev) => ({ ...(prev || {}), ...res.data.result }));
        setStep(2);
        toast.success(`${current.action} Confirmed!`);
      } else if (step === 2) {
        const res = await deliveryApi.confirmPickup(order.orderId, { lat: location.lat, lng: location.lng });
        setOrder((prev) => ({ ...(prev || {}), ...res.data.result }));
        setStep(3);
        toast.success(`${current.action} Confirmed!`);
      } else if (step === 3) {
        setStep(4);
        toast.success(`${current.action} Confirmed!`);
      } else {
        router.push(`/confirm-delivery/${order.orderId}`);
      }
      toTop();
    } catch (error) {
      toast.error(error.locationMessage || apiMessage(error, "Failed to update status"));
      // The server says this step is not possible (for example the seller already packed it, or it was already
      // saved): show the real state instead of a button that cannot work.
      if (error.response?.status === 409 && order?.orderId) {
        try {
          const fresh = await deliveryApi.getOrderDetails(order.orderId);
          const ord = fresh?.data?.result;
          if (ord) {
            setOrder(ord);
            setStep(getPersistedRiderStep(ord));
          }
        } catch {
          // the next tap or the live updates will bring it up to date
        }
      }
    } finally {
      setActionLabel("");
    }
  };

  const handleNavigate = () => {
    const goingToStore = isReturn ? step > 1 : step < 3;
    if (goingToStore) {
      const url = storeNavigationUrl(order?.seller);
      if (url) Linking.openURL(url).catch(() => toast.error("Could not open Maps."));
      else toast.error("This store has no address or location saved. Please call the store to ask the way.");
      return;
    }
    const dest = order?.address?.location;
    const ok = dest && typeof dest.lat === "number" && typeof dest.lng === "number" && Number.isFinite(dest.lat) && Number.isFinite(dest.lng);
    Linking.openURL(ok ? `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}` : "https://maps.google.com").catch(() => toast.error("Could not open Maps."));
  };

  const handleOtpGenerated = () => {
    setShowOtpInput(true);
    toast.success("OTP sent to customer!");
  };

  const handleOtpValidationSuccess = (data) => {
    const updated = data?.result || data?.data?.result;
    setShowOtpInput(false);
    setPickupProofSubmitted(false);
    if (isReturn) {
      setStep(3);
      if (updated) setOrder(updated);
      toTop();
      toast.success("✅ Pickup verified! Navigate to seller for drop-off.");
    } else {
      setStep(4);
      setOrder(updated ? { ...updated, status: "delivered", workflowStatus: "DELIVERED" } : (prev) => (prev ? { ...prev, status: "delivered", workflowStatus: "DELIVERED" } : prev));
      toTop();
      toast.success("✅ Order delivered successfully!");
    }
  };

  const handleAcceptReturn = async () => {
    if (accepting) return;
    setAccepting(true);
    try {
      const res = await deliveryApi.acceptReturnPickup(order.orderId);
      setOrder(res.data.result);
      toast.success("Return pickup task accepted!");
      setStep(1);
    } catch (e) {
      toast.error(apiMessage(e, "Failed to accept task"));
    } finally {
      setAccepting(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (!order) return null;

  const orderShortId = typeof order.orderId === "string" ? order.orderId.slice(-8) : order.orderId;
  const stageText = isCancelled ? "Cancelled" : (isReturn ? STAGE_LABEL.ret : STAGE_LABEL.normal)[publicStage];
  const chip = isCancelled
    ? { bg: "#FEF2F2", fg: "#DC2626", border: "#FECACA" }
    : isDelivered
      ? { bg: "#ECFDF5", fg: "#047857", border: "#A7F3D0" }
      : publicStage === 2
        ? { bg: "#FEF3C7", fg: "#B45309", border: "#FEF3C7" }
        : { bg: colors.brand100, fg: colors.brand700, border: colors.brand100 };
  const showCollect = isCashPayment(order) && !isReturn && !isCancelled && step < 4;
  const showMap = !isCancelled && (isReturn ? step < 5 : step < 4) && (!isReturn || isAssignedRider);

  const showBottomButton = !isCancelled && ((isReturn && (step === 1 || step === 3) && isAssignedRider) || (!isReturn && step >= 1 && step <= 2));
  const bottomLabel = actionLabel || (isReturn ? (step === 1 ? "ARRIVED AT CUSTOMER" : step === 3 ? "ARRIVED AT SELLER" : steps[step - 1]?.action) : steps[step - 1]?.action);

  const header = (
    <LinearGradient {...headerGradient} style={[s.header, { paddingTop: Math.max(24, insets.top + 8) }]}>
      <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
        <Pressable onPress={goBack} style={s.back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}>
          <ChevronLeft size={24} color={colors.slate800} />
        </Pressable>
        <Text style={s.title} numberOfLines={1}>Order #{orderShortId}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <View style={[s.chip, { backgroundColor: chip.bg, borderColor: chip.border }]}>
          <Text style={[s.chipText, { color: chip.fg }]}>{stageText.toUpperCase()}</Text>
        </View>
        {showCollect ? (
          <View style={s.collect}>
            <Text style={s.collectText}>COLLECT CASH: ₹{Math.max(0, (order.pricing?.total || 0) - (order.pricing?.walletAmount || 0) - (order.codAdvance?.amount || 0))}</Text>
          </View>
        ) : null}
      </View>
    </LinearGradient>
  );

  const footer =
    showBottomButton || isCancelled ? (
      <View style={[s.footer, { paddingBottom: 16 + insets.bottom }]}>
        {isCancelled ? (
          <Pressable onPress={() => router.replace("/history")} style={[s.bigBtn, { backgroundColor: "#F3F4F6", borderWidth: 1, borderColor: "#D1D5DB" }]} accessibilityRole="button">
            <Text style={[s.bigBtnText, { color: "#1F2937", fontSize: 16 }]}>Back to Order History</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={handleNextStep}
            disabled={Boolean(actionLabel)}
            style={({ pressed }) => [s.bigBtn, { backgroundColor: steps[step - 1]?.color || colors.primary, opacity: actionLabel ? 0.8 : pressed ? 0.9 : 1 }]}
            accessibilityRole="button"
          >
            {actionLabel ? <ActivityIndicator size="small" color="#fff" style={{ marginRight: 8 }} /> : null}
            <Text style={s.bigBtnText}>{bottomLabel}</Text>
          </Pressable>
        )}
      </View>
    ) : null;

  return (
    <Page header={header} scrollRef={scrollRef} bg="#F8FAFC" noNavPadding footer={footer} contentStyle={{ paddingBottom: showBottomButton || isCancelled ? 120 : 40 }}>
      <View style={{ padding: 16, gap: 16 }}>
        {isReturnWaitAccept ? <ReturnAcceptCard order={order} distanceText={summary.totalDistanceText} accepting={accepting} onAccept={handleAcceptReturn} /> : null}
        {isReturn && order.returnDeliveryBoy && !isAssignedRider ? <TakenByOtherBanner /> : null}

        {isCancelled ? <CancelledBanner order={order} /> : null}

        {showMap ? (
          <View style={s.mapBox}>
            <RouteMap orderId={orderId} phase={phase} order={order} onRouteStatsChange={setRouteStats} />
          </View>
        ) : null}

        {isDelivered ? <DeliveredBanner order={order} isReturn={isReturn} /> : null}
        {!isCancelled && !isDelivered ? <EtaCard summary={summary} /> : null}
        {!isCancelled ? <Stepper stage={publicStage} /> : null}

        {(isReturn ? step === 1 || step === 2 : step <= 2) ? (
          <PlaceCard
            icon={isReturn ? User : Store}
            tint={colors.primary}
            headBg="rgba(238,238,255,0.5)"
            title={isReturn ? "Customer Pickup" : "Pickup Location"}
            subtitle={<Text style={s.placeSub}>{isReturn ? "Customer Address" : "Store Location"}</Text>}
            phone={isReturn ? order.address?.phone : order.seller?.phone}
          >
            <Text style={s.placeName}>{isReturn ? order.address?.name || "Customer" : storeInfo.name}</Text>
            <Text style={s.placeAddr}>
              {isReturn
                ? order.address?.address || "Address not available"
                : storeInfo.address || (storeInfo.pinnedOnly ? "No written address. The store is pinned on the map, tap Navigate to Store." : "Address not available")}
            </Text>
            {!isReturn && !storeInfo.canNavigate ? (
              <Text style={s.warn}>
                This store has no address or map location saved.{storeInfo.phone ? " Call the store to ask the way." : " Please contact support."}
              </Text>
            ) : null}
            {!isCancelled ? <NavigateButton title={isReturn ? "Navigate to Customer" : "Navigate to Store"} onPress={handleNavigate} disabled={!isReturn && !storeInfo.canNavigate} /> : null}
          </PlaceCard>
        ) : null}

        {(isReturn ? step === 3 || step === 4 : step >= 3) && step < 5 ? (
          <PlaceCard
            icon={isReturn ? Store : User}
            tint={colors.brand600}
            headBg="rgba(245,245,255,0.5)"
            title={isReturn ? "Return Drop" : "Customer Details"}
            subtitle={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2, flexWrap: "wrap" }}>
                <View style={[s.pay, isDelivered ? s.payDone : isCashPayment(order) ? s.payCash : s.payOnline]}>
                  <Text style={[s.payText, { color: isDelivered ? "#047857" : isCashPayment(order) ? "#B45309" : colors.brand700 }]}>
                    {isDelivered ? (isCashPayment(order) ? "CASH (COLLECTED)" : "PAID ONLINE") : order.payment?.method?.toUpperCase() || "PENDING"}
                  </Text>
                </View>
                <Text style={s.bill}>Bill: Rs.{order.pricing?.total}</Text>
              </View>
            }
            phone={isReturn ? order.seller?.phone : order.address?.phone}
            withSms
          >
            <Text style={s.placeName}>{isReturn ? storeInfo.name : order.address?.name || "Customer"}</Text>
            <Text style={[s.placeAddr, { marginBottom: isReturn ? 12 : 4 }]}>{isReturn ? storeInfo.address || "Address not available" : order.address?.address}</Text>
            {!isReturn ? <Text style={[s.placeAddr, { marginBottom: 16 }]}>{order.address?.city}</Text> : null}
            {!isDelivered && !isCancelled ? <NavigateButton dark title={isReturn ? "Navigate to Seller" : "Navigate to Customer"} onPress={handleNavigate} /> : null}
          </PlaceCard>
        ) : null}

        <ItemsCard order={order} isReturn={isReturn} expanded={itemsExpanded} onToggle={() => setItemsExpanded((v) => !v)} />

        {/* Return step 2: proof, then ask for the customer's code */}
        {isReturn && step === 2 && !showOtpInput && isAssignedRider ? (
          !pickupProofSubmitted ? (
            <ReturnPickupProofUpload orderId={orderId} onSubmitted={() => setPickupProofSubmitted(true)} />
          ) : (
            <Card style={s.otpCard}>
              <View style={s.otpHead}>
                <ShieldCheck size={24} color={colors.primary} />
                <Text style={s.otpTitle}>Request Pickup OTP</Text>
              </View>
              <Text style={s.otpText}>Proof uploaded ✅. Slide to send OTP to customer.</Text>
              <DeliverySlideButton orderId={orderId} onSuccess={handleOtpGenerated} isReturn label="SLIDE TO SEND CUSTOMER OTP" color="#6666FF" />
            </Card>
          )
        ) : null}

        {/* Normal delivery step 3: ask for the customer's code */}
        {!isReturn && step === 3 && !showOtpInput ? (
          <Card style={s.otpCard}>
            <View style={s.otpHead}>
              <ShieldCheck size={24} color={colors.primary} />
              <Text style={s.otpTitle}>Generate Delivery OTP</Text>
            </View>
            <Text style={s.otpText}>Slide to generate OTP for the customer.</Text>
            <DeliverySlideButton orderId={orderId} onSuccess={handleOtpGenerated} />
          </Card>
        ) : null}

        {/* Return step 4: ask the seller for the drop code */}
        {isReturn && step === 4 && !showDropOtpInput && isAssignedRider ? (
          <Card style={[s.otpCard, { borderColor: "#DCFCE7" }]}>
            <View style={s.otpHead}>
              <ShieldCheck size={24} color="#16A34A" />
              <Text style={s.otpTitle}>Request Seller OTP</Text>
            </View>
            <Text style={s.otpText}>Slide to send OTP to seller (via app + SMS). Seller will share it with you.</Text>
            <DeliverySlideButton
              orderId={orderId}
              isReturnDrop
              label="SLIDE TO SEND SELLER OTP"
              color="#16A34A"
              onSuccess={() => {
                setShowDropOtpInput(true);
                toast.success("OTP sent to seller!");
              }}
            />
          </Card>
        ) : null}

        {showOtpInput ? (
          <Card style={s.otpCard}>
            <OtpInput orderId={orderId} isReturn={isReturn} isReturnDrop={false} onSuccess={handleOtpValidationSuccess} onCancel={() => setShowOtpInput(false)} />
          </Card>
        ) : null}

        {isReturn && showDropOtpInput ? (
          <Card style={[s.otpCard, { borderColor: "#DCFCE7" }]}>
            <OtpInput
              orderId={orderId}
              isReturnDrop
              onSuccess={(data) => {
                const updated = data?.result || data?.data?.result;
                if (updated) setOrder(updated);
                setStep(5);
                toast.success("✅ Return complete! Commission credited to your wallet.");
                leaveTimer.current = setTimeout(() => router.replace("/"), 1800);
              }}
              onCancel={() => setShowDropOtpInput(false)}
            />
          </Card>
        ) : null}
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "rgba(102,102,255,0.2)" },
  back: { padding: 4, marginRight: 4 },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate800, flexShrink: 1 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.5 },
  collect: { marginTop: 4, backgroundColor: colors.primary, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  collectText: { fontFamily: fonts.black, fontSize: 10, color: "#fff" },
  mapBox: { borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: "rgba(226,232,240,0.5)", backgroundColor: "#fff", elevation: 3 },
  placeSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.primary },
  placeName: { fontFamily: fonts.bold, fontSize: 18, color: "#111827", marginBottom: 4 },
  placeAddr: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: "#6B7280", marginBottom: 16 },
  warn: { fontFamily: fonts.semibold, fontSize: 12, color: "#B45309", backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A", borderRadius: 12, padding: 12, marginBottom: 12 },
  pay: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  payDone: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  payCash: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  payOnline: { backgroundColor: colors.brand50, borderColor: colors.brand200 },
  payText: { fontFamily: fonts.bold, fontSize: 10 },
  bill: { fontFamily: fonts.medium, fontSize: 10, color: "#9CA3AF" },
  otpCard: { padding: 24, borderRadius: 24, borderWidth: 1, borderColor: "#F1F5F9" },
  otpHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
  otpTitle: { fontFamily: fonts.bold, fontSize: 18, color: "#1F2937" },
  otpText: { fontFamily: fonts.regular, fontSize: 14, color: "#6B7280", marginBottom: 16 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 16, backgroundColor: "rgba(255,255,255,0.97)", borderTopWidth: 1, borderTopColor: "#E2E8F0", elevation: 12 },
  bigBtn: { height: 56, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", elevation: 3 },
  bigBtnText: { fontFamily: fonts.bold, fontSize: 18, color: "#fff" },
});

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { ArrowUpRight, CheckCircle2, MapPin, Navigation, Phone, Truck, User } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import Page from "../components/Page";
import { Pagination, SearchBox, Tabs } from "../components/extras";
import { Sheet, VariantBadge } from "../components/ui";
import { subscribeToOrderLocation, subscribeToOrderRoute } from "../realtime/trackingClient";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { toast } from "../utils/toast";

const PAGE_SIZE = 10;

// Web Badge variants -> the native VariantBadge keys
const getStatusVariant = (status) => {
  switch (status) {
    case "Out for Delivery":
    case "On the Way":
      return "info";
    case "Rider at Store":
    case "Pickup Scheduled":
    case "In Transit":
      return "primary";
    case "Rider Heading to Store":
    case "Finding Rider":
    case "AWB Generated":
    case "At Store":
      return "warning";
    case "Delivered":
      return "success";
    default:
      return "gray";
  }
};

const coordsToLatLng = (coords) => {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
};

const isCompletedToday = (dateValue) => {
  if (!dateValue) return false;
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return false;
  const now = new Date();
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
};

const hhmm = (v) => new Date(v).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const formatOrder = (order) => {
  const isShiprocket = order.fulfillmentType === "SHIPROCKET";
  const courierName = order.shiprocket?.courierName || "Shiprocket Courier";
  const awb = order.shiprocket?.awb || null;
  const trackingUrl = order.shiprocket?.trackingUrl || (awb ? `https://shiprocket.co/tracking/${awb}` : null);
  const srStatus = String(order.shiprocket?.currentStatus || "").toUpperCase();

  let uiStatus = "Finding Rider";
  if (isShiprocket) {
    // AWB Generated -> Pickup Scheduled -> In Transit -> Out for Delivery -> Delivered
    if (order.status === "delivered" || srStatus === "DELIVERED") uiStatus = "Delivered";
    else if (order.status === "out_for_delivery" || srStatus === "OUT_FOR_DELIVERY") uiStatus = "Out for Delivery";
    else if (srStatus === "IN_TRANSIT") uiStatus = "In Transit";
    else if (srStatus === "PICKUP_SCHEDULED" || order.status === "packed") uiStatus = "Pickup Scheduled";
    else if (srStatus === "AWB_ASSIGNED" || order.status === "confirmed") uiStatus = "AWB Generated";
    else uiStatus = "Pending Shipment";
  } else if (order.status === "delivered") {
    uiStatus = "Delivered";
  } else if (order.status === "out_for_delivery" || (Number(order.deliveryRiderStep) >= 3 && order.status !== "delivered")) {
    uiStatus = "Out for Delivery";
  } else if (order.deliveryBoy) {
    if (Number(order.deliveryRiderStep) === 2 || (order.status === "packed" && Number(order.deliveryRiderStep) >= 2)) uiStatus = "Rider at Store";
    else uiStatus = "Rider Heading to Store";
  }

  const sellerLoc =
    coordsToLatLng(order.seller?.location?.coordinates) ||
    (order.seller?.location?.lat && order.seller?.location?.lng ? { lat: order.seller.location.lat, lng: order.seller.location.lng } : null);
  const destLoc = order.address?.location ? { lat: order.address.location.lat, lng: order.address.location.lng } : null;
  const riderLoc =
    coordsToLatLng(order.deliveryBoy?.location?.coordinates) ||
    (order.deliveryBoy?.location?.lat && order.deliveryBoy?.location?.lng ? { lat: order.deliveryBoy.location.lat, lng: order.deliveryBoy.location.lng } : null);

  return {
    id: order._id,
    orderId: order.orderId,
    status: uiStatus,
    rawStatus: order.status,
    isShiprocket,
    courierName,
    awb,
    trackingUrl,
    partnerName: isShiprocket ? courierName : order.deliveryBoy?.name || "Finding Rider...",
    deliveryBoy:
      !isShiprocket && order.deliveryBoy
        ? {
            name: order.deliveryBoy.name,
            phone: order.deliveryBoy.phone,
            avatar: order.deliveryBoy.name?.charAt(0) || "?",
            image: order.deliveryBoy.profileImage || order.deliveryBoy.image || null,
            rating: order.deliveryBoy.rating || 4.8,
            location: riderLoc,
          }
        : null,
    startTime: order.createdAt ? hhmm(order.createdAt) : "",
    deliveredAt: order.deliveredAt || null,
    updatedAt: order.updatedAt || null,
    estimatedDelivery: order.deliveryEstimate || (isShiprocket ? "3-4 days" : "20-30 mins"),
    customerName: order.customer?.name || "Customer",
    customerPhone: order.address?.phone || order.customer?.phone || "",
    address: order.address ? `${order.address.address || ""}, ${order.address.city || ""}`.trim() : "",
    sellerLocation: sellerLoc,
    destinationLocation: destLoc,
    deliveryBoyLocation: riderLoc,
  };
};

const DeliveryCard = memo(function DeliveryCard({ dlv, onAction }) {
  const live = dlv.isShiprocket && dlv.trackingUrl;
  return (
    <View style={s.card}>
      <View style={s.partner}>
        {dlv.isShiprocket ? (
          <View style={[s.avatar, { backgroundColor: "#0EA5E9" }]}>
            <Truck size={20} color={colors.white} />
          </View>
        ) : dlv.status === "Finding Rider" ? (
          <View style={[s.avatar, { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A" }]}>
            <ActivityIndicator size="small" color="#D97706" />
          </View>
        ) : dlv.deliveryBoy?.image ? (
          <Image source={{ uri: dlv.deliveryBoy.image }} style={s.avatar} contentFit="cover" />
        ) : (
          <View style={[s.avatar, { backgroundColor: colors.slate100, borderWidth: 1, borderColor: colors.slate200 }]}>
            {dlv.deliveryBoy ? <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate600 }}>{dlv.deliveryBoy.avatar}</Text> : <User size={20} color={colors.slate400} />}
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.kicker}>{dlv.isShiprocket ? "Courier Partner  ·  Shiprocket" : "Delivery Fleet"}</Text>
          <Text style={s.partnerName} numberOfLines={1}>
            {dlv.isShiprocket ? dlv.courierName : dlv.deliveryBoy ? dlv.deliveryBoy.name : "Finding Rider..."}
          </Text>
          {dlv.isShiprocket ? (
            <Text style={s.mono} numberOfLines={1}>{dlv.awb ? `AWB: ${dlv.awb}` : "AWB Pending"}</Text>
          ) : dlv.deliveryBoy?.phone ? (
            <Pressable onPress={() => Linking.openURL(`tel:${dlv.deliveryBoy.phone}`).catch(() => {})} style={s.phoneRow} hitSlop={6}>
              <Phone size={11} color={colors.brand600} />
              <Text style={s.phoneText}>{dlv.deliveryBoy.phone}</Text>
            </Pressable>
          ) : (
            <Text style={[s.mono, { color: "#D97706" }]}>Searching nearby partners</Text>
          )}
        </View>
      </View>

      <View style={s.orderRow}>
        <Text style={s.oid}>#{dlv.orderId}</Text>
        <VariantBadge variant={getStatusVariant(dlv.status)} label={dlv.status === "Rider at Store" ? "Rider at Store (Ready)" : dlv.status} textStyle={s.badgeText} />
        {dlv.isShiprocket ? <VariantBadge variant="info" label="Pan-India Courier" textStyle={s.badgeText} /> : null}
      </View>
      <View style={s.custRow}>
        <User size={12} color={colors.slate400} />
        <Text style={s.custName} numberOfLines={1}>
          {dlv.customerName}
          {dlv.customerPhone ? <Text style={s.custPhone}> ({dlv.customerPhone})</Text> : null}
        </Text>
        <View style={{ marginLeft: "auto" }}>
          <Text style={s.timingLabel}>Order Timing</Text>
          <Text style={s.timing}>{dlv.startTime || "—"}</Text>
        </View>
      </View>

      <View style={s.addrBox}>
        <MapPin size={11} color={colors.primary} />
        <Text style={s.addr} numberOfLines={1}>{dlv.address || "Customer Address"}</Text>
        <Text style={s.eta}>ETA: {dlv.estimatedDelivery}</Text>
      </View>

      <Pressable onPress={() => onAction(dlv)} style={({ pressed }) => [s.actionBtn, pressed && { opacity: 0.85 }]} accessibilityLabel={live ? "Open Shiprocket Live Tracking" : "Open Live GPS Fleet Map"}>
        {live ? <ArrowUpRight size={16} color={colors.white} /> : <Truck size={16} color={colors.white} />}
        <Text style={s.actionText}>{live ? "Track" : "Live Map"}</Text>
      </Pressable>
    </View>
  );
});

const dispatchText = (status) =>
  status === "Finding Rider"
    ? "Looking for available delivery partners nearby. Once accepted, live GPS route will appear on the map."
    : status === "Rider Heading to Store"
      ? "Rider is en route to your store. Keep the packed order ready at the counter."
      : status === "Rider at Store"
        ? "Rider has arrived at your store! Hand over the parcel and confirm dispatch."
        : status === "Out for Delivery"
          ? "Parcel picked up! Rider is on the way to the customer destination."
          : "Order delivery completed successfully.";

const kmText = (m) => (Number.isFinite(m) && m > 0 ? (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`) : null);
const minText = (sec) => (Number.isFinite(sec) && sec > 0 ? `${Math.max(1, Math.round(sec / 60))} min` : null);

export default function DeliveryTracking() {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("Active");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [riderLocation, setRiderLocation] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);

  const fetchDeliveries = useCallback(async (quiet) => {
    try {
      const response = await sellerApi.getOrders({ page: 1, limit: 100 });
      const payload = response.data?.result || {};
      const collected = Array.isArray(payload.items) ? payload.items : Array.isArray(response.data?.results) ? response.data.results : [];
      // only orders that are confirmed, packed, out for delivery or delivered
      setDeliveries(collected.filter((o) => o.status !== "pending" && o.status !== "cancelled").map(formatOrder));
    } catch {
      if (quiet !== true) toast.error("Failed to fetch tracking data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDeliveries();
  }, [fetchDeliveries]);
  useLiveRefresh(() => fetchDeliveries(true), { topics: ["activity"] });

  // live rider position + route while the sheet is open
  useEffect(() => {
    if (!selected?.orderId || selected.isShiprocket) {
      setRiderLocation(null);
      setRouteInfo(null);
      return undefined;
    }
    const orderId = selected.orderId;
    const unsubLoc = subscribeToOrderLocation(orderId, (loc) => {
      if (loc && typeof loc.lat === "number" && typeof loc.lng === "number") setRiderLocation({ lat: loc.lat, lng: loc.lng });
    });
    const unsubRoute = subscribeToOrderRoute(orderId, (routeData) => {
      if (routeData?.polyline) setRouteInfo(routeData);
    });
    sellerApi
      .getOrderRoute(orderId, { phase: selected.status === "Out for Delivery" ? "delivery" : "pickup" })
      .then((res) => {
        const r = res.data?.result || res.data;
        if (r?.polyline) setRouteInfo(r);
      })
      .catch(() => {
        // non-fatal if no route is cached yet
      });
    return () => {
      unsubLoc();
      unsubRoute();
    };
  }, [selected]);

  const handleAction = useCallback((dlv) => {
    if (dlv.isShiprocket && dlv.trackingUrl) {
      Linking.openURL(dlv.trackingUrl).catch(() => toast.error("Could not open the tracking page."));
    } else {
      setSelected(dlv);
    }
  }, []);

  const filtered = useMemo(
    () =>
      deliveries.filter((dlv) => {
        const target = `${dlv.orderId} ${dlv.partnerName || ""} ${dlv.customerName || ""} ${dlv.awb || ""}`.toLowerCase();
        const matches = !searchTerm || target.includes(searchTerm.toLowerCase());
        const done = dlv.status === "Delivered";
        if (activeTab === "Active") return matches && !done;
        if (activeTab === "Completed") return matches && done;
        return matches;
      }),
    [deliveries, searchTerm, activeTab],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const stats = useMemo(
    () => [
      { label: "On the Way", value: deliveries.filter((d) => ["On the Way", "Out for Delivery", "In Transit"].includes(d.status)).length, Icon: Truck, fg: colors.brand600, bg: colors.brand50 },
      {
        label: "At Store",
        value: deliveries.filter((d) => ["At Store", "Finding Rider", "Rider Heading to Store", "Rider at Store", "AWB Generated", "Pickup Scheduled", "Pending Shipment"].includes(d.status)).length,
        Icon: MapPin,
        fg: "#D97706",
        bg: "#FFFBEB",
      },
      { label: "Completed Today", value: deliveries.filter((d) => d.status === "Delivered" && isCompletedToday(d.deliveredAt || d.updatedAt)).length, Icon: CheckCircle2, fg: colors.emerald600, bg: "#ECFDF5" },
    ],
    [deliveries],
  );

  const openInMaps = () => {
    if (!selected) return;
    const rider = riderLocation || selected.deliveryBoyLocation;
    const pickup = selected.status !== "Out for Delivery";
    const dest = pickup ? selected.sellerLocation : selected.destinationLocation;
    let url = "https://maps.google.com";
    if (rider && dest) url = `https://www.google.com/maps/dir/?api=1&origin=${rider.lat},${rider.lng}&destination=${dest.lat},${dest.lng}`;
    else if (dest) url = `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}`;
    else if (rider) url = `https://www.google.com/maps/search/?api=1&query=${rider.lat},${rider.lng}`;
    Linking.openURL(url).catch(() => toast.error("Could not open Maps."));
  };

  const sel = selected;
  const liveLoc = riderLocation || sel?.deliveryBoyLocation;
  const dist = kmText(Number(routeInfo?.distanceMeters));
  const dur = minText(Number(routeInfo?.duration));

  return (
    <Page
      title="Delivery Tracking"
      subtitle="Monitor active deliveries, assigned partners, and real-time fleet movement."
      onRefresh={fetchDeliveries}
    >
      {loading ? (
        <View style={s.loadBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={s.loadText}>Tracking Fleet...</Text>
        </View>
      ) : (
        <>
          <View style={{ gap: 12 }}>
            {stats.map(({ label, value, Icon, fg, bg }) => (
              <View key={label} style={s.stat}>
                <View style={[s.statIcon, { backgroundColor: bg }]}>
                  <Icon size={20} color={fg} />
                </View>
                <View>
                  <Text style={s.statLabel}>{label}</Text>
                  <Text style={s.statValue}>{value}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={s.panel}>
            <Tabs tabs={["Active", "Completed", "All"]} active={activeTab} onChange={(t) => { setActiveTab(t); setPage(1); }} />
            <View style={{ padding: 12 }}>
              <SearchBox value={searchTerm} onChangeText={(t) => { setSearchTerm(t); setPage(1); }} placeholder="Search ID, Partner or AWB..." />
            </View>
            <View style={{ padding: 12, paddingTop: 0, gap: 12 }}>
              {paginated.map((dlv) => (
                <DeliveryCard key={dlv.id} dlv={dlv} onAction={handleAction} />
              ))}
              {filtered.length === 0 ? (
                <View style={s.empty}>
                  <View style={s.emptyIcon}>
                    <Truck size={32} color={colors.slate300} />
                  </View>
                  <Text style={s.emptyTitle}>No tracking orders found</Text>
                  <Text style={s.emptyText}>No active dispatches matching current filter or search.</Text>
                </View>
              ) : null}
            </View>
            {filtered.length > 0 ? (
              <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
                <Pagination page={safePage} totalPages={totalPages} total={filtered.length} onPageChange={setPage} loading={loading} />
              </View>
            ) : null}
          </View>
        </>
      )}

      {/* Live fleet sheet: no map SDK in the app, so position + route facts + Open in Google Maps */}
      <Sheet visible={!!sel} onClose={() => setSelected(null)} title={sel ? `Live Fleet Tracking • #${sel.orderId}` : ""}>
        {sel ? (
          <View style={{ padding: 16, paddingTop: 0, gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <VariantBadge variant={getStatusVariant(sel.status)} label={sel.status} textStyle={s.badgeText} />
              <Text style={{ flex: 1, fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 }} numberOfLines={2}>
                Customer: <Text style={{ fontFamily: fonts.bold, color: colors.slate800 }}>{sel.customerName}</Text> ({sel.address})
              </Text>
            </View>

            <View style={s.liveBox}>
              <View style={s.liveIcon}>
                <Navigation size={22} color={colors.brand600} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.kicker}>Rider position</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.slate900 }}>
                  {liveLoc ? `${liveLoc.lat.toFixed(5)}, ${liveLoc.lng.toFixed(5)}` : "Waiting for the rider's GPS"}
                </Text>
                <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.slate500, marginTop: 2 }}>
                  ETA: {dur || sel.estimatedDelivery || "15 mins"}
                  {dist ? `  ·  ${dist} on the route` : ""}
                </Text>
              </View>
            </View>
            <Pressable onPress={openInMaps} style={({ pressed }) => [s.mapsBtn, pressed && { opacity: 0.85 }]}>
              <MapPin size={16} color={colors.white} />
              <Text style={s.actionText}>Open in Google Maps</Text>
            </Pressable>

            <View style={s.riderCard}>
              <View style={s.riderAvatar}>
                {sel.deliveryBoy?.image ? (
                  <Image source={{ uri: sel.deliveryBoy.image }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                ) : sel.deliveryBoy?.avatar ? (
                  <Text style={{ fontFamily: fonts.black, fontSize: 14, color: colors.slate600 }}>{sel.deliveryBoy.avatar}</Text>
                ) : (
                  <User size={20} color={colors.slate400} />
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[s.kicker, { color: colors.brand600 }]}>Assigned Partner</Text>
                <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate900 }} numberOfLines={1}>{sel.deliveryBoy?.name || "Assigning Rider..."}</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: sel.deliveryBoy?.phone ? colors.slate500 : "#D97706" }} numberOfLines={1}>
                  {sel.deliveryBoy?.phone || "Searching nearby fleet"}
                </Text>
              </View>
              {sel.deliveryBoy?.phone ? (
                <Pressable onPress={() => Linking.openURL(`tel:${sel.deliveryBoy.phone}`).catch(() => {})} style={s.callBtn}>
                  <Phone size={12} color={colors.white} />
                  <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.white }}>Call</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={s.dispatch}>
              <Text style={[s.kicker, { color: "#B45309", marginBottom: 4 }]}>Store Dispatch Status</Text>
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate700, lineHeight: 18 }}>{dispatchText(sel.status)}</Text>
            </View>
          </View>
        ) : null}
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  loadBox: { minHeight: 280, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderRadius: 24, borderWidth: 1, borderColor: colors.slate100 },
  loadText: { marginTop: 16, fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  stat: { flexDirection: "row", alignItems: "center", gap: 16, padding: 16, backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100 },
  statIcon: { height: 40, width: 40, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  statLabel: { fontFamily: fonts.black, fontSize: 9, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  statValue: { fontFamily: fonts.black, fontSize: 20, color: colors.slate900, marginTop: 2 },
  panel: { backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  card: { backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, padding: 10, gap: 10 },
  partner: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: "rgba(248,250,252,0.8)", borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate100 },
  avatar: { height: 44, width: 44, borderRadius: radius.lg, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  kicker: { fontFamily: fonts.black, fontSize: 8, color: colors.primary, textTransform: "uppercase", letterSpacing: 1 },
  partnerName: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
  mono: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate500, marginTop: 2 },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4, alignSelf: "flex-start" },
  phoneText: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate600 },
  orderRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, paddingHorizontal: 4 },
  oid: { fontFamily: fonts.black, fontSize: 11, color: colors.slate900 },
  badgeText: { fontFamily: fonts.black, fontSize: 8, textTransform: "uppercase", letterSpacing: 0.8 },
  custRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 },
  custName: { flexShrink: 1, fontFamily: fonts.black, fontSize: 10, color: colors.slate900, textTransform: "capitalize" },
  custPhone: { fontFamily: fonts.medium, color: colors.slate500, textTransform: "none" },
  timingLabel: { fontFamily: fonts.black, fontSize: 8, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1, textAlign: "right" },
  timing: { fontFamily: fonts.black, fontSize: 10, color: colors.primary, textAlign: "right" },
  addrBox: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "rgba(248,250,252,0.7)", borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate100 },
  addr: { flex: 1, fontFamily: fonts.bold, fontSize: 10, color: colors.slate600 },
  eta: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate500 },
  actionBtn: { height: 44, borderRadius: radius.lg, backgroundColor: colors.slate900, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  actionText: { fontFamily: fonts.black, fontSize: 11, color: colors.white, textTransform: "uppercase", letterSpacing: 1 },
  empty: { alignItems: "center", paddingVertical: 48, backgroundColor: "rgba(248,250,252,0.6)", borderRadius: radius.xl, borderWidth: 1, borderStyle: "dashed", borderColor: colors.slate200 },
  emptyIcon: { height: 64, width: 64, borderRadius: radius.xl, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  emptyText: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, marginTop: 4, textAlign: "center", paddingHorizontal: 16 },
  liveBox: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.xl, backgroundColor: colors.brand50, borderWidth: 1, borderColor: colors.brand100 },
  liveIcon: { height: 44, width: 44, borderRadius: radius.lg, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  mapsBtn: { height: 46, borderRadius: radius.lg, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  riderCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.xl, backgroundColor: "rgba(248,250,252,0.7)", borderWidth: 1, borderColor: colors.slate100 },
  riderAvatar: { height: 44, width: 44, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.slate200, alignItems: "center", justifyContent: "center" },
  callBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.lg, backgroundColor: colors.brand500 },
  dispatch: { padding: 14, borderRadius: radius.xl, backgroundColor: "rgba(255,251,235,0.7)", borderWidth: 1, borderColor: "#FEF3C7" },
});

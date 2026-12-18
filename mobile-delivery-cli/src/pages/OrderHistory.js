import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter } from "../navigation/router";
import { Calendar, ChevronRight, Clock, Filter, MapPin, Package, Search } from "lucide-react-native";
import { GradientHeader } from "../components/Page";
import DeliveryFooter from "../components/DeliveryFooter";
import { Card } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import { onOrderStatusUpdate } from "../realtime/orderSocket";
import { toast } from "../utils/toast";
import { BOTTOM_NAV_HEIGHT } from "../panel/BottomNav";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius } from "../theme";

const FILTERS = ["All", "Delivered", "Cancelled", "Returns"];

const displayOrderStatus = (order) => {
  if (order?.taskStatus) return order.taskStatus === "returned" ? "returned to store" : order.taskStatus;
  if (order?.isReturnTask || order?.taskType === "RETURN") {
    if (order?.returnStatus === "returned" || order?.returnStatus === "refund_completed") return "returned to store";
    if (order?.returnStatus === "return_in_transit") return "in transit";
    if (order?.returnStatus === "return_pickup_assigned") return "pickup assigned";
    return order?.returnStatus || "return";
  }
  if (order?.workflowStatus === "DELIVERED" || order?.status === "delivered") return "delivered";
  if (order?.workflowStatus === "CANCELLED" || order?.status === "cancelled") return "cancelled";
  return order?.status || "active";
};

const getOrderEarnings = (order) => {
  if (order?.taskEarnings != null) return order.taskEarnings;
  if (order?.isReturnTask || order?.taskType === "RETURN") return order.returnDeliveryCommission ?? order.returnCommission ?? 0;
  if (order?.workflowStatus === "CANCELLED" || order?.status === "cancelled") return 0;
  if (order?.riderEarnings != null) return order.riderEarnings;
  if (order?.delivery?.riderEarning != null) return order.delivery.riderEarning;
  return Math.round((order?.pricing?.total || 0) * 0.1);
};

const getOrderDistanceText = (order) => {
  if (order?.delivery?.routeDistanceKm) return `${order.delivery.routeDistanceKm} km`;
  if (order?.delivery?.routeDistanceMeters) return `${(order.delivery.routeDistanceMeters / 1000).toFixed(1)} km`;
  return null;
};
const getOrderDurationText = (order) => (order?.delivery?.routeDurationMinutes ? `${order.delivery.routeDurationMinutes} min` : null);

const when = (d) => {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  return `${x.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${x.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
};

function statusColors(text) {
  if (text === "delivered") return { bg: "#ECFDF5", fg: "#047857", border: "#A7F3D0" };
  if (text === "returned to store" || text === "returned") return { bg: "#FAF5FF", fg: "#7E22CE", border: "#E9D5FF" };
  if (text === "cancelled") return { bg: "#FEF2F2", fg: "#DC2626", border: "#FEE2E2" };
  return { bg: colors.brand100, fg: colors.primary, border: "rgba(102,102,255,0.2)" };
}

export default function OrderHistory() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [query, setQuery] = useState("");
  const seq = useRef(0);
  const ctrl = useRef(null);

  const load = useCallback(async (status) => {
    ctrl.current?.abort();
    const ac = new AbortController();
    ctrl.current = ac;
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await deliveryApi.getOrderHistory({ status }, { signal: ac.signal });
      if (mine !== seq.current) return;
      const list = res.data?.results ?? res.data?.result ?? [];
      setOrders(Array.isArray(list) ? list : []);
    } catch (e) {
      if (e?.code === "ERR_CANCELED" || e?.name === "CanceledError" || e?.name === "AbortError") return;
      if (mine === seq.current) toast.error("Failed to fetch order history");
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOrders([]);
    load(filter);
    return () => ctrl.current?.abort();
  }, [filter, load]);

  // Coming back to the app refreshes the list (web: when the tab becomes visible again).
  useEffect(() => {
    let wasBackground = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") wasBackground = true;
      else if (wasBackground) {
        wasBackground = false;
        load(filter);
      }
    });
    return () => sub.remove();
  }, [filter, load]);

  // Live status changes from the server
  useEffect(() => {
    const off = onOrderStatusUpdate((payload) => {
      if (!payload?.orderId) return;
      const target = String(payload.orderId);
      const ws = payload.workflowStatus;
      const st = payload.status;
      setOrders((prev) =>
        prev.map((ord) => {
          const id = String(ord.orderId || ord._id || "");
          if (id === target || id.endsWith(target) || target.endsWith(id)) {
            return { ...ord, ...payload, status: st || (ws ? ws.toLowerCase() : ord.status), workflowStatus: ws || ord.workflowStatus };
          }
          return ord;
        })
      );
    });
    return () => off?.();
  }, []);

  const q = query.toLowerCase();
  const shown = orders.filter((o) => {
    const oid = String(o.orderId ?? o.originalOrderId ?? "");
    return (
      oid.toLowerCase().includes(q) ||
      String(o.taskType ?? "").toLowerCase().includes(q) ||
      o.customer?.name?.toLowerCase().includes(q) ||
      o.seller?.shopName?.toLowerCase().includes(q)
    );
  });

  const open = (order) => {
    const id = order.orderId || order.originalOrderId || order.orderMongoId || order._id;
    if (!id) return toast.error("Missing order reference");
    router.push(`/order-details/${encodeURIComponent(String(id))}`);
  };

  const initialLoading = loading && orders.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: "#f1f4f8" }}>
      <GradientHeader>
        <Text style={s.title}>Order History</Text>
        <View style={s.search}>
          <Search size={18} color={colors.slate400} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search Order ID, Customer..."
            placeholderTextColor={colors.slate400}
            style={s.searchInput}
            autoCorrect={false}
            returnKeyType="search"
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
          {FILTERS.map((f) => {
            const on = filter === f.toLowerCase();
            return (
              <Pressable key={f} onPress={() => setFilter(f.toLowerCase())} style={[s.filter, on && s.filterOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Text style={[s.filterText, on && { color: colors.white, fontFamily: fonts.black }]}>{f}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </GradientHeader>

      <FlatList
        data={initialLoading ? [] : shown}
        keyExtractor={(o, i) => String(o._id || o.orderId || i)}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: BOTTOM_NAV_HEIGHT + 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && orders.length > 0} onRefresh={() => load(filter)} colors={[colors.primary]} />}
        ListHeaderComponent={
          loading && orders.length > 0 ? (
            <View style={s.updating}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={s.updatingText}>Updating…</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => <OrderCard order={item} onPress={() => open(item)} />}
        ListEmptyComponent={
          initialLoading ? (
            <View style={{ paddingVertical: 80, alignItems: "center" }}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <View style={s.empty}>
              <View style={s.emptyIcon}><Filter size={32} color={colors.slate400} /></View>
              <Text style={s.emptyTitle}>No Orders Found</Text>
              <Text style={s.emptyText}>Try changing your filters.</Text>
            </View>
          )
        }
        ListFooterComponent={<DeliveryFooter />}
      />
    </View>
  );
}

function OrderCard({ order, onPress }) {
  const isReturn = Boolean(order.isReturnTask || order.taskType === "RETURN");
  const statusText = displayOrderStatus(order);
  const sc = statusColors(statusText);
  const cancelled = statusText === "cancelled";
  const dist = getOrderDistanceText(order);
  const dur = getOrderDurationText(order);
  const count = order.items?.length || 1;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card style={s.card}>
        <View style={s.cardTop}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <View style={s.tagRow}>
              {isReturn ? (
                <View style={[s.tag, { backgroundColor: "#FAF5FF", borderColor: "#E9D5FF" }]}><Text style={[s.tagText, { color: "#7E22CE" }]}>🔄 RETURN TASK</Text></View>
              ) : (
                <View style={[s.tag, { backgroundColor: "#EFF6FF", borderColor: "#BFDBFE" }]}><Text style={[s.tagText, { color: "#1D4ED8" }]}>📦 FORWARD DELIVERY</Text></View>
              )}
              <Text style={s.oid}>#{order.orderId}</Text>
              <View style={[s.status, { backgroundColor: sc.bg, borderColor: sc.border }]}><Text style={[s.statusText, { color: sc.fg }]}>{statusText.toUpperCase()}</Text></View>
            </View>
            <View style={s.dateRow}>
              <Calendar size={12} color={colors.slate400} />
              <Text style={s.dateText}>{when(order.taskDate || order.createdAt)}</Text>
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[s.earn, cancelled && { color: colors.slate400 }]}>₹{getOrderEarnings(order)}</Text>
            <Text style={s.earnLabel}>{cancelled ? "No Earnings" : "Earnings"}</Text>
          </View>
        </View>

        <View style={s.route}>
          <View style={s.routeRow}>
            <View style={[s.dot, { backgroundColor: colors.primary }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.routeLabel}>{isReturn ? "Pickup (Customer)" : "Store (Pickup)"}</Text>
              <Text style={s.routeName} numberOfLines={1}>{isReturn ? order.customer?.name || "Customer" : order.seller?.shopName || "Unknown Store"}</Text>
            </View>
          </View>
          <View style={[s.routeRow, s.routeSecond]}>
            <View style={[s.dot, { backgroundColor: "#5555EE" }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.routeLabel}>{isReturn ? "Drop (Store)" : "Customer (Drop)"}</Text>
              <Text style={s.routeName} numberOfLines={1}>{isReturn ? order.seller?.shopName || "Store" : order.customer?.name || "Customer"}</Text>
            </View>
          </View>
        </View>

        <View style={s.bottom}>
          <View style={s.chips}>
            {cancelled ? (
              <View style={[s.chip, { backgroundColor: "#FEF2F2", borderColor: "#FEE2E2" }]}><Text style={[s.chipText, { color: "#DC2626", fontFamily: fonts.bold }]}>Cancelled Order</Text></View>
            ) : (
              <>
                {dist ? <View style={s.chip}><MapPin size={12} color={colors.slate400} /><Text style={s.chipText}>{dist}</Text></View> : null}
                {dur ? <View style={s.chip}><Clock size={12} color={colors.slate400} /><Text style={s.chipText}>{dur}</Text></View> : null}
                <View style={s.chip}><Package size={12} color={colors.slate400} /><Text style={s.chipText}>{count} {count === 1 ? "item" : "items"}</Text></View>
              </>
            )}
          </View>
          <View style={s.view}>
            <Text style={s.viewText}>View Details</Text>
            <ChevronRight size={14} color={colors.primary} />
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 20, color: "#111827", marginBottom: 16 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F3F4F6", borderRadius: radius.xl, paddingHorizontal: 12, marginBottom: 16 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: "#111827", paddingVertical: 10 },
  filter: { height: 36, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: "#E5E7EB", backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  filterOn: { backgroundColor: colors.primary, borderColor: "transparent", elevation: 3 },
  filterText: { fontFamily: fonts.bold, fontSize: 12, color: "#4B5563" },
  updating: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 4 },
  updatingText: { fontFamily: fonts.medium, fontSize: 12, color: colors.primary },
  empty: { alignItems: "center", paddingVertical: 48 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center", marginBottom: 16 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 18, color: "#111827" },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: "#6B7280", marginTop: 4 },
  card: { padding: 16, borderRadius: radius.xl, borderWidth: 1, borderColor: "#F1F5F9" },
  cardTop: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  tagRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 4 },
  tag: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: fonts.black, fontSize: 10, letterSpacing: 0.6 },
  oid: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  status: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { fontFamily: fonts.bold, fontSize: 10 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  dateText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate400 },
  earn: { fontFamily: fonts.black, fontSize: 18, color: colors.slate900 },
  earnLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400 },
  route: { backgroundColor: colors.white, borderRadius: radius.lg, padding: 12, borderWidth: 1, borderColor: "rgba(102,102,255,0.15)", marginVertical: 12 },
  routeRow: { flexDirection: "row", alignItems: "flex-start" },
  routeSecond: { borderTopWidth: 1, borderTopColor: "rgba(102,102,255,0.1)", paddingTop: 8, marginTop: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, marginRight: 8 },
  routeLabel: { fontFamily: fonts.regular, fontSize: 11, color: "#6B7280", marginBottom: 2 },
  routeName: { fontFamily: fonts.medium, fontSize: 14, color: "#1F2937" },
  bottom: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#F3F4F6", borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4 },
  chipText: { fontFamily: fonts.regular, fontSize: 11, color: "#6B7280" },
  view: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end" },
  viewText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
});

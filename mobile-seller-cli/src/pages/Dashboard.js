import { useEffect, useMemo, useState } from "react";
import { Image } from "../components/Img";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import { ArrowUpRight, Clock, DollarSign, Eye, MapPin, Package, Phone, Plus, Banknote, ShoppingBag, Truck } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import Page from "../components/Page";
import { AreaChart, HBarChart } from "../components/charts";
import { Button, Card, Sheet, Spinner, VariantBadge } from "../components/ui";
import { usePanel } from "../panel/PanelContext";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { getLegacyStatusFromOrder } from "../utils/orderStatus";
import { toast } from "../utils/toast";

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const statusVariant = (status) => {
  switch ((status || "").toLowerCase()) {
    case "pending":
      return "warning";
    case "processing":
    case "confirmed":
      return "info";
    case "packed":
      return "primary";
    case "delivered":
      return "success";
    case "cancelled":
      return "error";
    default:
      return "secondary";
  }
};

const statusLabel = (s) => String(s || "").replace(/_/g, " ");

function normalizeOrderForModal(order) {
  if (!order) return null;
  const addr = order.address;
  const addressStr = [addr?.line1, addr?.line2, addr?.city, addr?.state, addr?.pincode].filter(Boolean).join(", ");
  const items = (order.items || []).map((item) => ({
    name: item.name || item.productName || "Item",
    price: item.price ?? (item.quantity ? Number(item.totalPrice ?? 0) / Number(item.quantity) : 0),
    qty: item.quantity ?? 1,
    image: item.image || "",
  }));
  return {
    id: order.orderId,
    customer: { name: order.customer?.name || "Customer", phone: order.customer?.phone || "" },
    address: addressStr || "—",
    items,
    total: Number(order.pricing?.total ?? 0),
    status: order.status || "pending",
    payment: order.payment?.method === "cash" || order.payment?.method === "cod" ? "Cash on Delivery" : "Online Paid",
  };
}

export default function Dashboard() {
  const router = useRouter();
  const { orders, ordersLoading, refreshOrders } = usePanel();
  const [loading, setLoading] = useState(true);
  const [statsData, setStatsData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStats = async (quiet) => {
    try {
      const res = await sellerApi.getStats();
      if (res.data.success) setStatsData(res.data.result);
    } catch {
      if (quiet !== true) toast.error("Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchStats();
  }, []);
  useLiveRefresh(() => fetchStats(true), { topics: ["activity", "catalog"] });

  const safeOrders = useMemo(() => (Array.isArray(orders) ? orders : []), [orders]);
  const recent = useMemo(() => [...safeOrders].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 5), [safeOrders]);

  const chart = useMemo(() => {
    const raw = statsData?.salesTrend ?? statsData?.chartData ?? [];
    const arr = Array.isArray(raw) ? raw : [];
    if (arr.length > 0) return arr.map((d) => ({ name: d.name ?? d.date ?? "—", value: Number(d.sales ?? d.revenue ?? d.total ?? 0) || 0 }));
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return { name: dayNames[d.getDay()], value: 0 };
    });
  }, [statsData]);
  const maxSales = Math.max(0, ...chart.map((d) => d.value));
  const revenueMax = maxSales > 0 ? Math.ceil(maxSales * 1.15) : 1000;

  const topCategories = useMemo(() => {
    const list = statsData?.categoryMix || [];
    return [...list]
      .sort((a, b) => (Number(b.A) || 0) - (Number(a.A) || 0))
      .slice(0, 6)
      .map((item) => {
        const full = String(item.subject || "");
        return { label: full.length > 18 ? `${full.slice(0, 17)}…` : full, value: Number(item.A) || 0 };
      });
  }, [statsData]);

  const deliveredCount = statsData?.overview?.deliveredOrders ?? 0;
  const cancelledCount = statsData?.overview?.cancelledOrders ?? 0;
  const pendingCount =
    statsData?.overview?.pendingOrders != null
      ? statsData.overview.pendingOrders
      : safeOrders.filter((o) => ["pending", "processing", "confirmed", "packed", "shipped", "out_for_delivery"].includes(o.status)).length;
  const cancellationRateStr = statsData?.overview?.cancellationRate ?? "0.0%";

  const stats = [
    { label: "Total Earnings", value: statsData?.overview?.totalSales || "₹0", icon: DollarSign, bg: colors.brand50, fg: colors.brand600, description: "Your share after commission (delivered)", path: "/earnings" },
    { label: "Total Orders", value: String(statsData?.overview?.totalOrders || safeOrders.length), icon: ShoppingBag, bg: colors.brand50, fg: colors.brand600, description: "All-time placed orders", path: "/orders" },
    { label: "Avg Earning per Order", value: statsData?.overview?.avgOrderValue || "₹0", icon: Package, bg: "#FAF5FF", fg: "#9333EA", description: deliveredCount > 0 ? `Based on ${deliveredCount} delivered order${deliveredCount > 1 ? "s" : ""}` : "Based on delivered orders", path: "/orders" },
    { label: "Pending Orders", value: String(pendingCount), icon: Clock, bg: "#FFF7ED", fg: "#EA580C", description: cancelledCount > 0 ? `To fulfill • ${cancelledCount} cancelled (${cancellationRateStr})` : "Active orders to process", path: "/orders" },
  ];

  const actions = [
    { title: "Add New Product", description: "List a new item in your store", icon: Plus, path: "/products/add", primary: true },
    { title: "Process Orders", description: "View and manage pending orders", icon: Truck, path: "/orders" },
    { title: "View Earnings", description: "Check your revenue and payouts", icon: DollarSign, path: "/earnings", emerald: true },
  ];

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchStats(), Promise.resolve(refreshOrders())]);
    setRefreshing(false);
  };

  if (loading || ordersLoading) return <Spinner style={{ flex: 1, justifyContent: "center" }} />;

  return (
    <Page onRefresh={onRefresh} refreshing={refreshing} title="Dashboard" subtitle="Welcome back! Here's what's happening with your store today.">
      {stats.map((stat) => (
        <Pressable key={stat.label} onPress={() => router.navigate(stat.path)}>
          <Card>
            <View style={s.statRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.statLabel}>{stat.label}</Text>
                <Text style={s.statValue}>{stat.value}</Text>
                <Text style={s.statDesc}>{stat.description}</Text>
              </View>
              <View style={[s.statIcon, { backgroundColor: stat.bg }]}>
                <stat.icon size={24} color={stat.fg} />
              </View>
            </View>
          </Card>
        </Pressable>
      ))}

      {actions.map((a) => (
        <Pressable key={a.title} onPress={() => router.navigate(a.path)} style={[s.action, a.primary ? { backgroundColor: colors.primary, borderColor: colors.primary } : { backgroundColor: colors.white, borderColor: colors.slate200 }]}>
          <View style={[s.actionIcon, { backgroundColor: a.primary ? "rgba(255,255,255,0.2)" : a.emerald ? colors.brand50 : colors.slate100 }]}>
            <a.icon size={20} color={a.primary ? colors.white : a.emerald ? colors.brand600 : colors.slate700} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.actionTitle, a.primary && { color: colors.white }]}>{a.title}</Text>
            <Text style={[s.actionDesc, a.primary && { color: "rgba(255,255,255,0.9)" }]}>{a.description}</Text>
          </View>
          <ArrowUpRight size={16} color={a.primary ? "rgba(255,255,255,0.7)" : colors.slate600} />
        </Pressable>
      ))}

      <Card>
        <Text style={s.cardTitle}>Revenue Overview</Text>
        <Text style={s.cardSub}>{maxSales > 0 ? "Last 7 days performance" : "Last 7 days performance (No sales in this period)"}</Text>
        <View style={{ marginTop: 16 }}>
          <AreaChart data={chart} max={revenueMax} height={240} />
        </View>
      </Card>

      <Card>
        <Text style={s.cardTitle}>Top Categories</Text>
        <Text style={s.cardSub}>Most stocked categories in catalog</Text>
        <View style={{ marginTop: 16 }}>
          {topCategories.length === 0 ? <Text style={s.noData}>No category data available</Text> : <HBarChart data={topCategories} />}
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Recent Orders</Text>
            <Text style={s.cardSub}>Latest transactions from your store</Text>
          </View>
          <Pressable onPress={() => router.navigate("/orders")} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={s.viewAll}>View All</Text>
            <ArrowUpRight size={16} color={colors.primary} />
          </Pressable>
        </View>
        <View style={{ marginTop: 8 }}>
          {recent.length === 0 ? <Text style={s.noData}>No orders yet</Text> : null}
          {recent.map((order) => {
            const status = getLegacyStatusFromOrder(order);
            const initials = order.customer?.name?.split(" ").map((n) => n[0]).join("") || "C";
            return (
              <View key={order.orderId} style={s.orderRow}>
                <View style={s.avatar}>
                  <Text style={s.avatarText}>{initials}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.orderId}>{order.orderId}</Text>
                  <Text style={s.orderCust} numberOfLines={1}>{order.customer?.name || "Customer"}</Text>
                  <Text style={s.orderDate}>
                    {order.createdAt ? new Date(order.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={s.orderAmt}>₹{order.pricing?.total || 0}</Text>
                  <VariantBadge variant={statusVariant(status)} label={statusLabel(status)} textStyle={{ textTransform: "capitalize" }} />
                </View>
                <Pressable onPress={() => setSelected(normalizeOrderForModal(order))} hitSlop={8} style={{ padding: 6 }} accessibilityLabel="View order">
                  <Eye size={18} color={colors.slate600} />
                </Pressable>
              </View>
            );
          })}
        </View>
      </Card>

      <Sheet visible={!!selected} onClose={() => setSelected(null)} title="Order Details">
        {selected ? (
          <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <VariantBadge variant={statusVariant(selected.status)} label={statusLabel(selected.status)} textStyle={{ textTransform: "uppercase", fontFamily: fonts.black, letterSpacing: 1 }} />
              <Text style={s.hash}>#{selected.id}</Text>
            </View>
            <View>
              <View style={s.hRow}>
                <MapPin size={12} color={colors.primary} />
                <Text style={s.h4}>Delivery Address</Text>
              </View>
              <Text style={s.box}>{selected.address}</Text>
            </View>
            <View>
              <View style={s.hRow}>
                <Phone size={12} color={colors.brand500} />
                <Text style={s.h4}>Contact Info</Text>
              </View>
              <View style={s.boxWrap}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate800 }}>{selected.customer.name}</Text>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: colors.slate600, marginTop: 2 }}>{selected.customer.phone}</Text>
              </View>
            </View>
            <View style={s.summary}>
              <Text style={[s.h4, { color: colors.primary, marginBottom: 12 }]}>Order Summary</Text>
              <SumRow label="Subtotal" value={`₹${(selected.total - 10).toFixed(2)}`} />
              <SumRow label="Delivery Fee" value="₹10.00" valueColor={colors.brand600} />
              <View style={{ height: 1, backgroundColor: "rgba(102,102,255,0.1)", marginVertical: 8 }} />
              <SumRow label="Total" value={`₹${selected.total.toFixed(2)}`} valueColor={colors.primary} big />
            </View>
            <View style={s.pay}>
              <Text style={[s.h4, { marginBottom: 8 }]}>Payment Status</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Banknote size={20} color="#34D399" />
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.white }}>{selected.payment}</Text>
              </View>
            </View>
            <Text style={s.h4}>Items Ordered ({selected.items.length})</Text>
            {selected.items.map((item, idx) => (
              <View key={idx} style={s.item}>
                <View style={s.itemImg}>{item.image ? <Image source={{ uri: item.image }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Text style={{ color: colors.slate600 }}>—</Text>}</View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate900 }}>{item.name}</Text>
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 10, color: colors.slate600, marginTop: 2 }}>₹{Number(item.price).toFixed(2)} × {item.qty}</Text>
                </View>
                <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate900 }}>₹{(item.price * item.qty).toFixed(2)}</Text>
              </View>
            ))}
            <Button title="CLOSE" variant="outline" onPress={() => setSelected(null)} />
          </ScrollView>
        ) : null}
      </Sheet>
    </Page>
  );
}

const SumRow = ({ label, value, valueColor = colors.slate900, big }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
    <Text style={{ fontFamily: big ? fonts.black : fonts.bold, fontSize: big ? 14 : 12, color: big ? colors.slate900 : colors.slate600 }}>{label}</Text>
    <Text style={{ fontFamily: fonts.black, fontSize: big ? 14 : 12, color: valueColor }}>{value}</Text>
  </View>
);

const s = StyleSheet.create({
  statRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  statLabel: { fontFamily: fonts.medium, fontSize: 15, color: colors.slate600 },
  statValue: { fontFamily: fonts.bold, fontSize: 24, color: colors.slate900, marginTop: 6 },
  statDesc: { fontFamily: fonts.regular, fontSize: 13, color: colors.slate600, marginTop: 6 },
  statIcon: { padding: 12, borderRadius: radius.lg },
  action: { flexDirection: "row", alignItems: "center", gap: 16, padding: 20, borderRadius: radius.xl, borderWidth: 2 },
  actionIcon: { padding: 8, borderRadius: radius.lg },
  actionTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate900 },
  actionDesc: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate600, marginTop: 4 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate900 },
  cardSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 2 },
  noData: { fontFamily: fonts.regular, fontSize: 14, color: colors.slate400, textAlign: "center", paddingVertical: 32 },
  viewAll: { fontFamily: fonts.medium, fontSize: 14, color: colors.primary },
  orderRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.slate50 },
  avatar: { height: 32, width: 32, borderRadius: 16, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 },
  orderId: { fontFamily: fonts.semibold, fontSize: 13, color: colors.slate900 },
  orderCust: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate700 },
  orderDate: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate600 },
  orderAmt: { fontFamily: fonts.semibold, fontSize: 13, color: colors.slate900 },
  hash: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  hRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  h4: { fontFamily: fonts.black, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2 },
  box: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: colors.slate800, backgroundColor: colors.slate50, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  boxWrap: { backgroundColor: colors.slate50, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  summary: { backgroundColor: "rgba(102,102,255,0.05)", padding: 16, borderRadius: 24, borderWidth: 1, borderColor: "rgba(102,102,255,0.1)" },
  pay: { backgroundColor: colors.slate900, padding: 16, borderRadius: 24 },
  item: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100, backgroundColor: colors.white },
  itemImg: { height: 48, width: 48, borderRadius: 12, overflow: "hidden", backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.slate200 },
});

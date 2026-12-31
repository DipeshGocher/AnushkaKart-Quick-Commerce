import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { Image } from "../components/Img";
import LottieView from "lottie-react-native";
import { AlertCircle, Bell, CheckSquare, ChevronRight, Clock, Flame, MapPin, Package, Sun, TrendingUp, UserX, XCircle } from "lucide-react-native";
import Page, { GradientHeader } from "../components/Page";
import DeliveryFooter from "../components/DeliveryFooter";
import { Button, Card } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { useDelivery } from "../panel/DeliveryContext";
import { toast } from "../utils/toast";
import { apiMessage } from "../utils/format";
import { cardGradient, colors, fonts, radius, shadow } from "../theme";
import { subscribeLive } from "../live/live";

const TERMINAL_RETURN = ["returned", "refund_completed", "qc_passed", "qc_failed", "return_rejected", "cancelled"];
const EMPTY_STATS = { today: 0, todayDeliveries: 0, deliveries: 0, pendingDeliveries: 0, cancelledDeliveries: 0, growthPercentage: 0 };

function listFrom(res) {
  const d = res?.data;
  if (Array.isArray(d?.results)) return d.results;
  if (Array.isArray(d?.result)) return d.result;
  if (Array.isArray(d?.result?.orders)) return d.result.orders;
  return [];
}

export default function Dashboard() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const { settings } = useSettings();
  const { availableOrdersCount } = useDelivery();
  const isOnline = Boolean(user?.isOnline);
  const [tab, setTab] = useState("delivery");
  const [stats, setStats] = useState(EMPTY_STATS);
  const [unread, setUnread] = useState(0);
  const [returns, setReturns] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [acceptingId, setAcceptingId] = useState(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const res = await deliveryApi.getStats();
      if (alive.current && res?.data?.success) setStats((p) => ({ ...p, ...res.data.result }));
    } catch {
      /* the cards keep their last numbers */
    }
  }, []);
  const loadUnread = useCallback(async () => {
    try {
      const res = await deliveryApi.getNotifications();
      if (alive.current && res?.data?.success) setUnread(res.data.result?.unreadCount || 0);
    } catch {
      /* ignore */
    }
  }, []);
  const loadReturns = useCallback(async () => {
    try {
      const res = await deliveryApi.getAvailableOrders({ type: "return" });
      if (alive.current && res?.data?.success) setReturns(listFrom(res));
    } catch {
      /* ignore */
    }
  }, []);

  // Refresh every time the page comes into view (also after coming back from an order).
  useFocusEffect(
    useCallback(() => {
      const reload = () => {
        loadStats();
        loadUnread();
        if (isOnline && tab === "return") loadReturns();
      };
      reload();
      // while the page is open: an order or a payment changed
      return subscribeLive((topics) => topics.includes("activity") && reload());
    }, [loadStats, loadUnread, loadReturns, isOnline, tab])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadStats(), loadUnread(), refreshUser?.(), isOnline && tab === "return" ? loadReturns() : null]);
    setRefreshing(false);
  };

  const toggleOnline = async () => {
    if (toggling) return;
    const next = !isOnline;
    setToggling(true);
    try {
      await deliveryApi.updateProfile({ isOnline: next });
      await refreshUser();
      toast[next ? "success" : "info"](next ? "You are now ONLINE. Finding orders..." : "You are now OFFLINE. No new orders.");
    } catch {
      toast.error("Failed to update status");
    } finally {
      setToggling(false);
    }
  };

  const acceptReturn = async (orderId) => {
    if (acceptingId) return;
    setAcceptingId(orderId);
    try {
      const res = await deliveryApi.acceptReturnPickup(orderId);
      if (res?.data?.success) {
        toast.success("Return pickup accepted!");
        loadReturns();
        router.push(`/order-details/${orderId}`);
      }
    } catch (e) {
      toast.error(apiMessage(e, "Failed to accept return"));
    } finally {
      setAcceptingId(null);
    }
  };

  const logo = settings?.logoUrl ? { uri: settings.logoUrl } : require("../../assets/icon.png");
  const activeReturns = returns.filter((o) => !TERMINAL_RETURN.includes(o?.returnStatus));
  const riderId = String(user?._id || user?.id || "");

  const header = (
    <GradientHeader style={s.header}>
      <View style={s.logoRow}>
        <Image source={logo} style={s.logo} contentFit="contain" />
        <Text style={s.name} numberOfLines={1}>{user?.name || "Delivery Partner"}</Text>
      </View>
      <Pressable onPress={() => router.push("/notifications")} style={s.bell} accessibilityLabel="Notifications" accessibilityRole="button">
        <Bell size={20} color={colors.slate700} />
        {unread > 0 ? <View style={s.bellDot} /> : null}
      </Pressable>
    </GradientHeader>
  );

  return (
    <Page header={header} onRefresh={onRefresh} refreshing={refreshing} bg="#f1f4f8">
      {/* Online / offline */}
      <View style={s.pad}>
        <View style={s.onlineCard}>
          <View style={s.onlineLeft}>
            <View style={[s.onlineIcon, { backgroundColor: isOnline ? "rgba(102,102,255,0.1)" : colors.slate100 }]}>
              {isOnline ? <Sun size={20} color={colors.primary} strokeWidth={2.5} /> : <XCircle size={20} color={colors.slate400} strokeWidth={2.5} />}
            </View>
            <Text style={[s.onlineText, { color: isOnline ? colors.primary : colors.slate500 }]}>{isOnline ? "You are Online" : "You are Offline"}</Text>
          </View>
          <Pressable
            onPress={toggleOnline}
            disabled={toggling}
            style={[s.switch, { backgroundColor: isOnline ? colors.primary : colors.slate300, opacity: toggling ? 0.6 : 1 }]}
            accessibilityRole="switch"
            accessibilityState={{ checked: isOnline }}
            accessibilityLabel="Go online"
          >
            <View style={[s.knob, { marginLeft: isOnline ? 24 : 0 }]} />
          </Pressable>
        </View>
      </View>

      {/* Deliveries / Returns */}
      <View style={[s.pad, { marginBottom: 8 }]}>
        <View style={s.tabs}>
          {[["delivery", "Deliveries"], ["return", "Returns"]].map(([k, label]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
              <Text style={[s.tabText, tab === k && { color: colors.white }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[s.pad, { gap: 20 }]}>
        {/* Earnings card */}
        <LinearGradient {...cardGradient} style={s.earn}>
          <View style={s.circleA} />
          <View style={s.circleB} />
          <View style={{ flex: 1 }}>
            <Text style={s.earnLabel}>TODAY'S EARNINGS</Text>
            <Text style={s.earnValue}>₹{Number(stats.today || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</Text>
            <View style={s.flameRow}>
              <Flame size={13} color="#FDE047" fill={stats.today > 0 ? "#FDE047" : "none"} />
              <Text style={s.flameText}>
                {stats.today > 0
                  ? stats.todayDeliveries > 0
                    ? `${stats.todayDeliveries} order${stats.todayDeliveries > 1 ? "s" : ""} completed today`
                    : "Active earnings today"
                  : "Start delivering to earn today"}
              </Text>
            </View>
            <Pressable onPress={() => router.push("/earnings")} style={s.viewBtn} accessibilityRole="button">
              <Text style={s.viewBtnText}>View Details</Text>
              <ChevronRight size={14} color={colors.white} />
            </Pressable>
          </View>
          <View style={s.earnRight}>
            {stats.today > 0 ? (
              <View style={s.pill}>
                <TrendingUp size={12} color={colors.white} />
                <Text style={s.pillText}>{stats.growthPercentage > 0 ? `+${stats.growthPercentage}% ⇧` : `${stats.growthPercentage}%`}</Text>
              </View>
            ) : (
              <View style={[s.pill, { backgroundColor: "rgba(255,255,255,0.15)" }]}>
                <Clock size={11} color="rgba(255,255,255,0.8)" />
                <Text style={[s.pillText, { color: "rgba(255,255,255,0.85)" }]}>Today</Text>
              </View>
            )}
            <Image source={require("../../assets/wallet.png")} style={s.wallet} contentFit="contain" />
          </View>
        </LinearGradient>

        {/* Totals */}
        <View>
          <View style={s.totalsHead}>
            <Text style={s.totalsTitle}>TOTAL ORDERS (ALL-TIME)</Text>
            {stats.todayDeliveries > 0 ? (
              <View style={s.todayBadge}><Text style={s.todayBadgeText}>{stats.todayDeliveries} today</Text></View>
            ) : (
              <Text style={s.zeroToday}>0 today</Text>
            )}
          </View>
          <View style={s.statRow}>
            <StatCard label="COMPLETED" sub="Total Orders" value={stats.deliveries} tint={colors.primary} bg="rgba(238,238,255,0.6)" icon={CheckSquare} />
            <StatCard label="PENDING" sub="In-Transit" value={stats.pendingDeliveries || 0} tint="#D97706" bg="#FFFBEB" icon={Package} />
            <StatCard label="CANCELLED" sub="Total Orders" value={stats.cancelledDeliveries || 0} tint={colors.slate500} bg={colors.slate100} icon={UserX} />
          </View>
        </View>

        {/* Status / list */}
        {!isOnline ? (
          <View style={s.offline}>
            <View style={s.offlineIcon}><AlertCircle size={32} color={colors.slate400} /></View>
            <Text style={s.h3}>You are Offline</Text>
            <Text style={s.mutedCenter}>Go online to start receiving delivery requests and earning money.</Text>
          </View>
        ) : tab === "delivery" ? (
          availableOrdersCount > 0 ? (
            <View style={s.waiting}>
              <View style={s.waitIcon}><Package size={24} color={colors.primary} /></View>
              <Text style={[s.h3, { fontFamily: fonts.extrabold }]}>{availableOrdersCount === 1 ? "1 order waiting" : `${availableOrdersCount} orders waiting`}</Text>
              <Text style={s.waitText}>
                A fullscreen alert will open with <Text style={{ fontFamily: fonts.bold }}>Accept</Text> and <Text style={{ fontFamily: fonts.bold }}>Reject</Text>. Use that to respond before the timer ends.
              </Text>
              <View style={s.listening}>
                <View style={s.listenDot} />
                <Text style={s.listenText}>LISTENING FOR ASSIGNMENTS</Text>
              </View>
            </View>
          ) : (
            <View style={s.searching}>
              <LottieView source={require("../../assets/dashboard-riding.json")} autoPlay loop style={{ width: 160, height: 160 }} />
              <Text style={[s.h3, { color: colors.slate800 }]}>Finding Orders Nearby...</Text>
              <Text style={s.mutedCenter}>We're looking for delivery requests in your area. Stay online!</Text>
            </View>
          )
        ) : (
          <View style={{ gap: 16 }}>
            <View style={s.retHead}>
              <Text style={s.retTitle}>Available Return Pickups</Text>
              <View style={s.openBadge}><Text style={s.openBadgeText}>OPEN FOR ACCEPTANCE</Text></View>
            </View>
            {activeReturns.length > 0 ? (
              activeReturns.map((order) => {
                const mine = Boolean(order.returnDeliveryBoy && String(order.returnDeliveryBoy?._id || order.returnDeliveryBoy) === riderId);
                return (
                  <Card key={order._id || order.orderId} style={s.retCard}>
                    <View style={s.retTop}>
                      <View style={{ flex: 1 }}>
                        <View style={s.retTag}>
                          <Text style={s.retTagText}>RETURN TASK</Text>
                          {mine ? (
                            <View style={s.assigned}><Text style={s.assignedText}>{order.returnStatus === "return_in_transit" ? "IN TRANSIT" : "ASSIGNED"}</Text></View>
                          ) : null}
                        </View>
                        <Text style={s.retId}>#{order.orderId}</Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={s.retMoney}>₹{order.returnDeliveryCommission || 0}</Text>
                        <Text style={s.retMoneyLabel}>COMMISSION</Text>
                      </View>
                    </View>
                    <View style={{ gap: 8, marginBottom: 16 }}>
                      <View style={s.retLine}>
                        <MapPin size={12} color={colors.slate400} />
                        <Text style={s.retLineText} numberOfLines={1}>{order.seller?.shopName || "Store"}</Text>
                      </View>
                      <View style={s.retLine}>
                        <Package size={12} color={colors.slate400} />
                        <Text style={[s.retLineText, { fontSize: 11, fontFamily: fonts.medium, color: colors.slate500 }]}>Pickup from Customer & Return to Store</Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {mine ? (
                        <Button style={{ flex: 1 }} small title={order.returnStatus === "return_in_transit" ? "DROP TO STORE" : "CONTINUE PICKUP"} onPress={() => router.push(`/order-details/${order.orderId}`)} />
                      ) : (
                        <Button style={{ flex: 1 }} small title="ACCEPT PICKUP" loading={acceptingId === order.orderId} disabled={Boolean(acceptingId)} onPress={() => acceptReturn(order.orderId)} />
                      )}
                      <Pressable onPress={() => router.push(`/order-details/${order.orderId}`)} style={s.viewSmall} accessibilityRole="button">
                        <Text style={s.viewSmallText}>VIEW</Text>
                      </Pressable>
                    </View>
                  </Card>
                );
              })
            ) : (
              <View style={s.noReturns}>
                <View style={s.noRetIcon}><Package size={20} color={colors.slate400} /></View>
                <Text style={s.noRetTitle}>No returns nearby</Text>
                <Text style={s.noRetText}>Keep checking back for new return tasks.</Text>
              </View>
            )}
          </View>
        )}
      </View>
      <DeliveryFooter />
    </Page>
  );
}

function StatCard({ label, sub, value, tint, bg, icon: Icon }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <View style={[s.statIcon, { backgroundColor: bg }]}><Icon size={20} color={tint} strokeWidth={2.5} /></View>
      <Text style={s.statValue}>{value || 0}</Text>
      <Text style={s.statSub}>{sub}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24 },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, marginRight: 8 },
  logo: { width: 32, height: 32 },
  name: { fontFamily: fonts.bold, fontSize: 18, color: "#111827", flexShrink: 1 },
  bell: { padding: 10, backgroundColor: "rgba(255,255,255,0.9)", borderWidth: 1, borderColor: "rgba(102,102,255,0.2)", borderRadius: 999 },
  bellDot: { position: "absolute", top: 8, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: "#EF4444", borderWidth: 2, borderColor: colors.white },
  pad: { paddingHorizontal: 24 },
  onlineCard: { marginTop: 16, backgroundColor: colors.white, borderRadius: radius.xl, padding: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderColor: "rgba(102,102,255,0.25)", ...shadow.card },
  onlineLeft: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  onlineIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  onlineText: { fontFamily: fonts.bold, fontSize: 14 },
  switch: { width: 56, height: 32, borderRadius: 16, padding: 4, justifyContent: "center" },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.white, elevation: 2 },
  tabs: { marginTop: 16, flexDirection: "row", gap: 4, padding: 6, borderRadius: radius.xl, backgroundColor: "rgba(243,244,246,0.8)", borderWidth: 1, borderColor: "rgba(229,231,235,0.8)" },
  tab: { flex: 1, paddingVertical: 12, borderRadius: radius.lg, alignItems: "center" },
  tabOn: { backgroundColor: colors.primary, elevation: 3 },
  tabText: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 1.2, color: "#6B7280" },
  earn: { borderRadius: 24, padding: 20, flexDirection: "row", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", elevation: 6 },
  circleA: { position: "absolute", top: -80, right: -80, width: 160, height: 160, borderRadius: 80, backgroundColor: "rgba(255,255,255,0.1)" },
  circleB: { position: "absolute", bottom: -64, left: -64, width: 128, height: 128, borderRadius: 64, backgroundColor: "rgba(0,0,0,0.1)" },
  earnLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, color: "rgba(255,255,255,0.9)", marginBottom: 8 },
  earnValue: { fontFamily: fonts.black, fontSize: 35, color: colors.white, marginBottom: 6 },
  flameRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 20 },
  flameText: { fontFamily: fonts.bold, fontSize: 10, color: "#EEEEFF", flexShrink: 1 },
  viewBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, backgroundColor: "rgba(255,255,255,0.2)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  viewBtnText: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.white },
  earnRight: { alignItems: "flex-end", justifyContent: "space-between", marginLeft: 16 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(255,255,255,0.25)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 8 },
  pillText: { fontFamily: fonts.black, fontSize: 10, color: colors.white },
  wallet: { width: 80, height: 70, opacity: 0.95 },
  totalsHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8, paddingHorizontal: 4 },
  totalsTitle: { fontFamily: fonts.black, fontSize: 11, letterSpacing: 0.8, color: "#374151" },
  todayBadge: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  todayBadgeText: { fontFamily: fonts.bold, fontSize: 10, color: "#047857" },
  zeroToday: { fontFamily: fonts.semibold, fontSize: 10, color: colors.slate400 },
  statRow: { flexDirection: "row", gap: 12 },
  stat: { flex: 1, backgroundColor: colors.white, borderRadius: radius.xl, padding: 16, alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: "rgba(226,232,240,0.7)", ...shadow.card },
  statLabel: { fontFamily: fonts.black, fontSize: 10, letterSpacing: 0.8, color: "#374151", marginBottom: 8 },
  statIcon: { borderRadius: radius.lg, padding: 8, marginBottom: 4 },
  statValue: { fontFamily: fonts.black, fontSize: 20, color: "#111827" },
  statSub: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 },
  h3: { fontFamily: fonts.bold, fontSize: 18, color: "#111827", marginBottom: 6, textAlign: "center" },
  mutedCenter: { fontFamily: fonts.regular, fontSize: 14, color: "#6B7280", textAlign: "center", maxWidth: 250 },
  offline: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 32, alignItems: "center", borderWidth: 1, borderColor: "#F3F4F6", ...shadow.card },
  offlineIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#F3F4F6", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  waiting: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 24, alignItems: "center", borderWidth: 2, borderColor: "rgba(102,102,255,0.3)", elevation: 3 },
  waitIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(238,238,255,0.6)", borderWidth: 1, borderColor: "rgba(102,102,255,0.2)", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  waitText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: "#4B5563", textAlign: "center" },
  listening: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 },
  listenDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  listenText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1, color: colors.slate400 },
  searching: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 32, alignItems: "center", borderWidth: 2, borderStyle: "dashed", borderColor: "#E5E7EB" },
  retHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  retTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#1F2937" },
  openBadge: { backgroundColor: "rgba(102,102,255,0.1)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  openBadgeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary, fontStyle: "italic" },
  retCard: { padding: 16, borderWidth: 2, borderColor: "rgba(102,102,255,0.05)" },
  retTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 },
  retTag: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  retTagText: { fontFamily: fonts.black, fontSize: 10, letterSpacing: 1.2, color: "rgba(102,102,255,0.6)" },
  assigned: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  assignedText: { fontFamily: fonts.bold, fontSize: 9, color: "#047857" },
  retId: { fontFamily: fonts.bold, fontSize: 16, color: "#111827" },
  retMoney: { fontFamily: fonts.black, fontSize: 18, color: colors.brand600 },
  retMoneyLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 },
  retLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  retLineText: { fontFamily: fonts.regular, fontSize: 12, color: "#4B5563", flexShrink: 1 },
  viewSmall: { paddingHorizontal: 16, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.lg },
  viewSmallText: { fontFamily: fonts.black, fontSize: 10, letterSpacing: 1.2, color: colors.slate400 },
  noReturns: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 40, alignItems: "center", borderWidth: 2, borderStyle: "dashed", borderColor: "#F3F4F6" },
  noRetIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#F3F4F6", alignItems: "center", justifyContent: "center", marginBottom: 16, opacity: 0.6 },
  noRetTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#1F2937", marginBottom: 4 },
  noRetText: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400 },
});

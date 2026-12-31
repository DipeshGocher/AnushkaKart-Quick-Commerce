import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Bell, Clock, Megaphone } from "lucide-react-native";
import { GradientHeader } from "../components/Page";
import DeliveryFooter from "../components/DeliveryFooter";
import { deliveryApi } from "../api/deliveryApi";
import { onDeliveryBroadcastWithdrawn } from "../realtime/orderSocket";
import { BOTTOM_NAV_HEIGHT } from "../panel/BottomNav";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { routeFromNotificationData } from "../push/notificationLink";

const when = (d) => {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  return `${x.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${x.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
};

export default function Notifications() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull, quiet) => {
    try {
      if (pull) setRefreshing(true);
      else if (!quiet) setLoading(true);
      const res = await deliveryApi.getNotifications();
      if (res.data.success) setItems(res.data.result.notifications || []);
    } catch {
      if (!quiet) toast.error("Failed to fetch notifications");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);
  useLiveRefresh(() => load(false, true), { topics: ["activity"] });

  // An offer taken by another rider disappears from the list
  useEffect(
    () =>
      onDeliveryBroadcastWithdrawn((payload) => {
        const orderId = payload?.orderId;
        if (!orderId) return;
        setItems((cur) => cur.filter((n) => n?.data?.orderId !== orderId));
        toast.info("An order request was accepted by another partner.");
      }),
    []
  );

  const markRead = async (id) => {
    try {
      await deliveryApi.markNotificationRead(id);
      setItems((cur) => cur.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    } catch {
      toast.error("Failed to update status");
    }
  };

  // a tap marks it read and opens the page it is about
  const open = (n) => {
    if (!n.isRead) markRead(n._id);
    const path = routeFromNotificationData(n.data);
    if (path && path !== "/notifications") router.push(path);
  };

  const markAll = async () => {
    try {
      await deliveryApi.markAllNotificationsRead();
      setItems((cur) => cur.map((n) => ({ ...n, isRead: true })));
      toast.success("Marked all as read");
    } catch {
      toast.error("Failed to update status");
    }
  };

  const header = (
    <GradientHeader>
      <View style={s.headRow}>
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={s.back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}>
            <ArrowLeft size={24} color="#111827" />
          </Pressable>
          <Text style={s.title}>Notifications</Text>
        </View>
        {items.some((n) => !n.isRead) ? (
          <Pressable onPress={markAll} style={s.markAll} accessibilityRole="button"><Text style={s.markAllText}>Mark all read</Text></Pressable>
        ) : null}
      </View>
    </GradientHeader>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#f1f4f8" }}>
      {header}
      {loading ? (
        <View style={{ paddingVertical: 80, alignItems: "center" }}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n, i) => String(n._id || i)}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: BOTTOM_NAV_HEIGHT + 40 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[colors.primary]} />}
          renderItem={({ item: n }) => (
            <Pressable onPress={() => open(n)} accessibilityRole="button">
              <View style={[s.card, !n.isRead ? s.unread : { opacity: 0.9 }]}>
                {!n.isRead ? <View style={s.dot} /> : null}
                <View style={[s.icon, { backgroundColor: n.type === "order" ? colors.brand100 : n.isRead ? "#F3F4F6" : "#DBEAFE" }]}>
                  {n.type === "order" ? <Megaphone size={20} color={colors.primary} /> : <Bell size={20} color={n.isRead ? "#9CA3AF" : "#2563EB"} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.nTitle, !n.isRead ? { color: "#1e3a8a", fontFamily: fonts.extrabold } : { color: "#374151", fontFamily: fonts.bold }]}>{n.title}</Text>
                  <Text style={[s.nMsg, !n.isRead ? { color: "#111827", fontFamily: fonts.medium } : { color: "#6B7280" }]}>{n.message}</Text>
                  <View style={s.time}>
                    <Clock size={10} color="#9CA3AF" />
                    <Text style={s.timeText}>{when(n.createdAt)}</Text>
                  </View>
                </View>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={s.empty}>
              <View style={s.emptyIcon}><Bell size={40} color="#D1D5DB" /></View>
              <Text style={s.emptyTitle}>You're All Caught Up!</Text>
              <Text style={s.emptyText}>New notifications will appear here automatically.</Text>
            </View>
          }
          ListFooterComponent={<DeliveryFooter />}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { padding: 8, marginRight: 8 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: "#111827" },
  markAll: { paddingHorizontal: 8, paddingVertical: 6 },
  markAllText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  card: { flexDirection: "row", alignItems: "flex-start", backgroundColor: "#fff", borderRadius: 16, padding: 16, elevation: 1, overflow: "hidden" },
  unread: { backgroundColor: "rgba(245,245,255,0.9)", borderLeftWidth: 4, borderLeftColor: colors.brand500 },
  dot: { position: "absolute", top: 16, right: 16, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand500 },
  icon: { padding: 12, borderRadius: 999, marginRight: 16 },
  nTitle: { fontSize: 14, marginBottom: 2 },
  nMsg: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, marginBottom: 8 },
  time: { flexDirection: "row", alignItems: "center", gap: 4 },
  timeText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.6, color: "#9CA3AF" },
  empty: { alignItems: "center", paddingVertical: 80, paddingHorizontal: 24 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 18, color: "#111827", marginBottom: 8 },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: "#6B7280", textAlign: "center", maxWidth: 200 },
});

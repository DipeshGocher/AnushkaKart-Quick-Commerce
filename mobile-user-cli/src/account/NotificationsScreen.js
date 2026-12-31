import { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, BellRing } from "lucide-react-native";
import AccountHeader from "./AccountHeader";
import { customerApi } from "../api/customerApi";
import { toast } from "../utils/toast";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { useRouter } from "../navigation/router";
import { routeFromNotificationData } from "../push/notificationLink";
import { clearShownNotificationsAsync } from "../native/notifications";

// Port of customer/pages/NotificationsPage.jsx (login required: wrap with RequireAuth in the route file).
const timeAgo = (date) => {
  if (!date) return "";
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (isNaN(seconds) || seconds < 0) return "Just now";
  let interval = seconds / 31536000;
  if (interval > 1) return Math.floor(interval) + " years ago";
  interval = seconds / 2592000;
  if (interval > 1) return Math.floor(interval) + " months ago";
  interval = seconds / 86400;
  if (interval > 1) return Math.floor(interval) + " days ago";
  interval = seconds / 3600;
  if (interval > 1) return Math.floor(interval) + " hours ago";
  interval = seconds / 60;
  if (interval > 1) return Math.floor(interval) + " minutes ago";
  return "Just now";
};

const pickList = (resData) =>
  resData?.result?.items ||
  resData?.result?.notifications ||
  resData?.data?.notifications ||
  resData?.data?.items ||
  (Array.isArray(resData?.results) ? resData.results : null) ||
  (Array.isArray(resData?.result) ? resData.result : null) ||
  [];

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (quiet) => {
    try {
      const response = await customerApi.getNotifications();
      const list = pickList(response.data);
      setNotifications(list);
      // they are on screen now: the same ones leave the phone's tray and the app icon
      clearShownNotificationsAsync();
      // Unread ones are marked as read once they have been shown (same as the web).
      if (list.some((n) => !n.isRead)) {
        try {
          await customerApi.markNotificationsRead();
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        } catch {
          /* the list stays as it is */
        }
      }
    } catch {
      if (!quiet) toast.error("Failed to load notifications");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load(false);
  }, [load]);
  useLiveRefresh(() => load(true), { topics: ["activity"] });

  if (loading) {
    return (
      <View style={[styles.root, { paddingTop: insets.top, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" }]}>
        <ActivityIndicator size="small" color="#0F172A" />
      </View>
    );
  }

  const renderItem = ({ item: n }) => {
    const read = !!n.isRead;
    // a tap opens the order (or wallet, offer...) the message is about, like tapping it in the phone's tray
    const target = routeFromNotificationData({ eventType: n.type, ...n.data });
    const path = target && target !== "/notifications" ? target : null;
    return (
      <Pressable
        onPress={path ? () => router.push(path) : undefined}
        disabled={!path}
        accessibilityRole={path ? "button" : undefined}
        android_ripple={path ? { color: "rgba(15,23,42,0.06)" } : undefined}
        style={[styles.item, read ? styles.itemRead : styles.itemUnread]}
      >
        <View style={[styles.icon, { backgroundColor: read ? "#F1F5F9" : "rgba(102,102,255,0.1)" }]}>
          {read ? <Bell size={18} color="#94A3B8" /> : <BellRing size={18} color="#6666FF" />}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
            <Text style={[styles.itemTitle, { color: read ? "#334155" : "#0F172A", flex: 1 }]}>{n.title}</Text>
            <Text style={styles.time}>{timeAgo(n.createdAt || n.sentAt)}</Text>
          </View>
          <Text style={[styles.itemBody, { color: read ? "#64748B" : "#334155" }]}>{n.body || n.message}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AccountHeader title="Notifications" subtitle={`${notifications.length} ${notifications.length === 1 ? "notification" : "notifications"}`} fallback="/" />
      <FlatList
        data={notifications}
        keyExtractor={(n, i) => String(n.id || n._id || i)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 110, gap: 12, flexGrow: 1 }}
        initialNumToRender={10}
        windowSize={7}
        ListEmptyComponent={
          <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 80, paddingHorizontal: 16 }}>
            <View style={styles.emptyIcon}><Bell size={32} color="#94A3B8" /></View>
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptySub}>When you get notifications about orders or promotions, they'll show up here.</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  item: { padding: 16, borderRadius: 16, borderWidth: 1, flexDirection: "row", gap: 16 },
  itemRead: { backgroundColor: "#fff", borderColor: "#F1F5F9" },
  itemUnread: { backgroundColor: "rgba(102,102,255,0.05)", borderColor: "rgba(102,102,255,0.2)" },
  icon: { marginTop: 4, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontFamily: fonts.semibold, fontSize: 15 },
  time: { fontFamily: fonts.regular, fontSize: 10, color: "#94A3B8", paddingTop: 4 },
  itemBody: { fontFamily: fonts.regular, fontSize: 14, marginTop: 4, lineHeight: 20 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: "#F1F5F9", alignItems: "center", justifyContent: "center", marginBottom: 16 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 18, color: "#0F172A", marginBottom: 8 },
  emptySub: { fontFamily: fonts.regular, fontSize: 14, color: "#64748B", textAlign: "center", maxWidth: 250 },
});

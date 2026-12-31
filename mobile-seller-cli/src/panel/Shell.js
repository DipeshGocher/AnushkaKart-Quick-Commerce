import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Dimensions, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { useRouter, usePathname } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Archive,
  Bell,
  Box,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Clock,
  DollarSign,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Truck,
  User,
  Wallet,
  X,
} from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { onNotificationNew } from "../realtime/orderSocket";
import { colors, fonts, radius } from "../theme";
import { routeFromNotificationData } from "../push/notificationLink";
import { subscribeLive } from "../live/live";
import { toast } from "../utils/toast";
import { Dialog } from "../components/ui";

// Sidebar items of the web seller panel (modules/seller/routes/index.jsx). Paths are the same without "/seller".
export const NAV_ITEMS = [
  { label: "Dashboard", path: "/", icon: LayoutGrid, end: true },
  { label: "Products", path: "/products", icon: Box },
  { label: "Stock & Pricing", path: "/inventory", icon: Archive },
  { label: "Orders", path: "/orders", icon: Truck },
  { label: "Returns", path: "/returns", icon: Archive },
  { label: "Track Orders", path: "/tracking", icon: MapPin },
  { label: "Money Request", path: "/withdrawals", icon: DollarSign },
  { label: "Earnings", path: "/earnings", icon: DollarSign },
  { label: "Profile", path: "/profile", icon: User },
];

const BOTTOM_ITEMS = [
  { label: "Dashboard", path: "/", icon: LayoutDashboard, end: true },
  { label: "Orders", path: "/orders", icon: ClipboardList },
  { label: "Products", path: "/products", icon: Box },
  { label: "Earnings", path: "/earnings", icon: Wallet },
];

const isActive = (item, pathname) => (item.end ? pathname === item.path : pathname === item.path || pathname.startsWith(`${item.path}/`));

export const BOTTOM_NAV_HEIGHT = 64;

// ---------------- Topbar

export function Topbar({ onMenu }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, logout, token } = useAuth();
  const { settings } = useSettings();
  const logo = settings?.logoUrl ? { uri: settings.logoUrl } : require("../../assets/icon.png");
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await sellerApi.getNotifications();
      if (res.data.success) {
        setNotifications(res.data.result.notifications || []);
        setUnread(res.data.result.unreadCount || 0);
      }
    } catch {
      // keep what is shown
    }
  }, []);

  // socket "notification:new" is the main path; a 60 s poll covers a dropped connection
  useEffect(() => {
    if (!token) return undefined;
    fetchNotifications();
    let scheduled = null;
    const refresh = () => {
      if (scheduled) return;
      scheduled = setTimeout(() => {
        scheduled = null;
        fetchNotifications();
      }, 200);
    };
    const off = onNotificationNew(refresh);
    const offLive = subscribeLive((topics) => topics.includes("activity") && refresh());
    const poll = setInterval(fetchNotifications, 60000);
    return () => {
      if (scheduled) clearTimeout(scheduled);
      clearInterval(poll);
      off();
      offLive();
    };
  }, [token, fetchNotifications]);

  const markRead = async (id) => {
    try {
      if (!id) return;
      await sellerApi.markNotificationRead(id);
      fetchNotifications();
    } catch {
      toast.error("Failed to mark as read");
    }
  };
  // a tap marks it read and opens the page it is about
  const openNote = (n) => {
    if (!n.isRead) markRead(n._id || n.id);
    const path = routeFromNotificationData(n.data);
    if (!path) return;
    setShowNotes(false);
    router.navigate(path);
  };

  const markAll = async () => {
    try {
      await sellerApi.markAllNotificationsRead();
      fetchNotifications();
      toast.success("All caught up!");
    } catch {
      toast.error("Failed to mark all as read");
    }
  };

  return (
    <View style={[s.top, { paddingTop: insets.top, height: 56 + insets.top }]}>
      <View style={s.topLeft}>
        <Pressable onPress={onMenu} style={s.menuBtn} accessibilityLabel="Menu">
          <Menu size={20} color={colors.ink} />
        </Pressable>
        <View style={s.logoBox}>
          <Image source={logo} style={{ width: "100%", height: "100%" }} contentFit="contain" />
        </View>
      </View>
      <View style={s.topRight}>
        <Pressable onPress={() => setShowNotes(true)} style={[s.iconBtn, showNotes && { backgroundColor: "rgba(0,0,0,0.05)" }]} accessibilityLabel="Notifications">
          <Bell size={20} color="rgba(6,6,6,0.7)" />
          {unread > 0 ? <View style={s.dot} /> : null}
        </Pressable>
        <View style={s.sep} />
        <Pressable onPress={() => router.navigate("/profile")} style={s.avatarBtn} accessibilityLabel="View Profile">
          <View style={s.avatar}>
            <Text style={s.avatarText}>{(user?.name || "A")[0]}</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => setConfirmOut(true)} style={s.iconBtn} accessibilityLabel="Sign Out">
          <LogOut size={17} color={colors.rose600} />
        </Pressable>
      </View>

      <NotificationPopup visible={showNotes} notifications={notifications} onOpen={openNote} onMarkAll={markAll} onClose={() => setShowNotes(false)} top={56 + insets.top} />

      <Dialog
        visible={confirmOut}
        title="Sign out?"
        message="You will need to log in again to see your orders."
        onClose={() => setConfirmOut(false)}
        actions={
          <>
            <Pressable style={[s.dBtn, { backgroundColor: colors.slate100 }]} onPress={() => setConfirmOut(false)}>
              <Text style={[s.dBtnText, { color: colors.slate700 }]}>Stay</Text>
            </Pressable>
            <Pressable
              style={[s.dBtn, { backgroundColor: colors.rose500 }]}
              onPress={() => {
                setConfirmOut(false);
                logout();
              }}
            >
              <Text style={[s.dBtnText, { color: colors.white }]}>Sign Out</Text>
            </Pressable>
          </>
        }
      />
    </View>
  );
}

function NotificationPopup({ visible, notifications, onOpen, onMarkAll, onClose, top }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(15,23,42,0.35)" }} onPress={onClose}>
        <Pressable style={[s.popup, { marginTop: top }]} onPress={() => {}}>
          <View style={s.popHead}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={s.popBell}>
                <Bell size={16} color={colors.primary} />
              </View>
              <Text style={s.popTitle}>Notifications</Text>
            </View>
            {notifications.length > 0 ? (
              <Text onPress={onMarkAll} style={s.markAll}>Mark all as read</Text>
            ) : null}
          </View>
          {notifications.length > 0 ? (
            <FlatList
              data={notifications}
              keyExtractor={(n, i) => String(n?._id || n?.id || i)}
              style={{ maxHeight: Dimensions.get("window").height * 0.6 }}
              renderItem={({ item: n }) => {
                const message = n?.message || n?.body || "";
                const Icon = n.type === "order" ? CheckCircle2 : n.type === "payment" ? Clock : CircleAlert;
                const tone = n.type === "payment" ? { bg: "#FFFBEB", fg: "#D97706" } : { bg: colors.brand50, fg: colors.brand600 };
                return (
                  <Pressable onPress={() => onOpen(n)} style={[s.note, !n.isRead && { backgroundColor: "rgba(102,102,255,0.04)" }]}>
                    {!n.isRead ? <View style={s.unreadBar} /> : null}
                    <View style={[s.noteIcon, { backgroundColor: tone.bg }]}>
                      <Icon size={20} color={tone.fg} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 2 }}>
                        <Text style={[s.noteTitle, { color: n.isRead ? colors.slate600 : colors.slate900 }]} numberOfLines={1}>{n.title}</Text>
                        <Text style={s.noteDate}>{n.createdAt ? new Date(n.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : ""}</Text>
                      </View>
                      <Text style={s.noteMsg} numberOfLines={2}>{message}</Text>
                    </View>
                  </Pressable>
                );
              }}
            />
          ) : (
            <View style={{ paddingVertical: 48, paddingHorizontal: 24, alignItems: "center" }}>
              <View style={s.emptyBell}>
                <Bell size={32} color={colors.slate300} />
              </View>
              <Text style={{ fontFamily: fonts.black, fontSize: 14, color: colors.slate900, marginBottom: 4 }}>No New Notifications</Text>
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate400 }}>We'll alert you when something happens.</Text>
            </View>
          )}
          <Pressable onPress={onClose} style={s.popFoot}>
            <Text style={s.closePanel}>Close Panel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ---------------- Drawer (web: Sidebar mobile drawer)

export function Drawer({ visible, onClose }) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const appName = settings?.appName || "Anushka Connect";
  const logo = settings?.logoUrl ? { uri: settings.logoUrl } : require("../../assets/icon.png");
  const x = useRef(new Animated.Value(-300)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.spring(x, { toValue: 0, useNativeDriver: true, damping: 30, stiffness: 300, mass: 0.8 }).start();
    } else if (mounted) {
      Animated.timing(x, { toValue: -300, duration: 180, useNativeDriver: true }).start(({ finished }) => finished && setMounted(false));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (path) => {
    onClose();
    if (pathname !== path) router.navigate(path);
  };

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1 }}>
        <Pressable style={s.drawerBack} onPress={onClose} />
        <Animated.View style={[s.drawer, { transform: [{ translateX: x }], paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={s.dHead}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={s.dLogo}>
                <Image source={logo} style={{ width: "100%", height: "100%" }} contentFit="contain" />
              </View>
              <View>
                <Text style={s.dApp}>{appName}</Text>
                <Text style={s.dTitle}>Seller Panel</Text>
              </View>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close menu">
              <X size={20} color="rgba(6,6,6,0.6)" />
            </Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 16, paddingBottom: 24 }}>
            <Text style={s.core}>Core Management</Text>
            {NAV_ITEMS.map((item) => {
              const on = isActive(item, pathname);
              const Icon = item.icon;
              return (
                <Pressable key={item.path} onPress={() => go(item.path)} style={[s.item, on && s.itemOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <View style={[s.itemIcon, on && { backgroundColor: "rgba(255,255,255,0.2)" }]}>
                    <Icon size={16} color={on ? colors.white : "rgba(6,6,6,0.7)"} />
                  </View>
                  <Text style={[s.itemText, on && { color: colors.white, fontFamily: fonts.bold }]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={s.dFoot}>
            <View style={s.console}>
              <View style={s.consoleLogo}>
                <Image source={logo} style={{ width: "100%", height: "100%" }} contentFit="contain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.consoleTitle}>Seller Console</Text>
                <Text style={s.consoleSub}>Seller</Text>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ---------------- Floating dark bottom pill

export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[s.bottomWrap, { bottom: 12 + insets.bottom }]}>
      <View style={s.pill}>
        {BOTTOM_ITEMS.map((item) => {
          const on = isActive(item, pathname);
          const Icon = item.icon;
          return (
            <Pressable key={item.path} onPress={() => pathname !== item.path && router.navigate(item.path)} style={[s.tab, on && s.tabOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Icon size={16} color={on ? colors.primary : colors.slate400} />
              <Text style={[s.tabText, on ? { color: colors.slate900, fontFamily: fonts.black } : { color: colors.slate300 }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  top: { backgroundColor: "rgba(242,240,239,0.97)", borderBottomWidth: 1, borderBottomColor: "rgba(6,6,6,0.1)", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  topLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  menuBtn: { padding: 10, backgroundColor: "rgba(0,0,0,0.05)", borderRadius: radius.lg, borderWidth: 1, borderColor: "rgba(6,6,6,0.1)" },
  logoBox: { height: 32, width: 32, borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: "rgba(6,6,6,0.1)", backgroundColor: colors.white },
  topRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: { padding: 8, borderRadius: radius.lg },
  dot: { position: "absolute", top: 8, right: 8, height: 8, width: 8, borderRadius: 4, backgroundColor: colors.rose500, borderWidth: 2, borderColor: colors.white },
  sep: { height: 24, width: 1, backgroundColor: "rgba(229,231,235,0.7)", marginHorizontal: 2 },
  avatarBtn: { padding: 4 },
  avatar: { height: 32, width: 32, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white, textTransform: "uppercase" },
  dBtn: { flex: 1, minHeight: 46, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  dBtnText: { fontFamily: fonts.bold, fontSize: 13 },
  popup: { backgroundColor: colors.white, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, overflow: "hidden" },
  popHead: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(248,250,252,0.6)", borderBottomWidth: 1, borderBottomColor: colors.slate50 },
  popBell: { height: 32, width: 32, borderRadius: radius.md, backgroundColor: colors.brand100, alignItems: "center", justifyContent: "center" },
  popTitle: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  markAll: { fontFamily: fonts.black, fontSize: 10, color: colors.primary, textTransform: "uppercase", letterSpacing: 1.5 },
  note: { padding: 16, flexDirection: "row", gap: 16, borderBottomWidth: 1, borderBottomColor: colors.slate50 },
  unreadBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.primary, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  noteIcon: { height: 40, width: 40, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  noteTitle: { fontFamily: fonts.black, fontSize: 12, flex: 1 },
  noteDate: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate400 },
  noteMsg: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500, lineHeight: 17 },
  emptyBell: { height: 64, width: 64, borderRadius: 32, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  popFoot: { padding: 12, backgroundColor: "rgba(248,250,252,0.6)", borderTopWidth: 1, borderTopColor: colors.slate50, alignItems: "center" },
  closePanel: { fontFamily: fonts.black, fontSize: 10, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1.5 },
  drawerBack: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.6)" },
  drawer: { position: "absolute", left: 0, top: 0, bottom: 0, width: 288, backgroundColor: colors.page },
  dHead: { height: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: "rgba(6,6,6,0.1)" },
  dLogo: { height: 36, width: 36, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: "rgba(0,0,0,0.1)", backgroundColor: colors.white },
  dApp: { fontFamily: fonts.black, fontSize: 16, color: colors.ink, lineHeight: 18 },
  dTitle: { fontFamily: fonts.black, fontSize: 9, color: colors.primary, textTransform: "uppercase", letterSpacing: 3.2, marginTop: 4 },
  core: { paddingHorizontal: 12, fontFamily: fonts.black, fontSize: 9, color: "rgba(6,6,6,0.6)", textTransform: "uppercase", letterSpacing: 4.5, marginBottom: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, marginBottom: 6 },
  itemOn: { backgroundColor: colors.primary },
  itemIcon: { padding: 6, borderRadius: radius.md, backgroundColor: "rgba(0,0,0,0.05)" },
  itemText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  dFoot: { padding: 16, borderTopWidth: 1, borderTopColor: "rgba(6,6,6,0.1)" },
  console: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "rgba(0,0,0,0.04)", borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: "rgba(6,6,6,0.1)" },
  consoleLogo: { height: 32, width: 32, borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: "rgba(6,6,6,0.1)", backgroundColor: colors.white },
  consoleTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.ink },
  consoleSub: { fontFamily: fonts.black, fontSize: 9, color: "rgba(6,6,6,0.6)", textTransform: "uppercase", letterSpacing: 1.5 },
  bottomWrap: { position: "absolute", left: 12, right: 12, alignItems: "center" },
  pill: { width: "100%", maxWidth: 384, flexDirection: "row", alignItems: "center", justifyContent: "space-around", backgroundColor: "rgba(24,24,27,0.94)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", elevation: 12 },
  tab: { flex: 1, minWidth: 55, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 16 },
  tabOn: { backgroundColor: colors.white },
  tabText: { fontSize: 10, fontFamily: fonts.medium, letterSpacing: -0.2 },
});

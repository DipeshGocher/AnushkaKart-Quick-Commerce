import { useState, useRef } from "react";
import { View, Text, Pressable, ScrollView, Modal, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ChevronLeft, ChevronRight, CalendarCheck, CreditCard, Wallet, MapPinned, Heart, LifeBuoy, ShieldCheck, Info, LogOut, AlertTriangle,
} from "lucide-react-native";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { customerApi } from "../api/customerApi";
import { t } from "../i18n";
import { toast } from "../utils/toast";
import { fonts } from "../theme";

// Port of customer/pages/ProfilePage.jsx (mobile view). Login required: the route file wraps it with RequireAuth.
const formatIndiaPhone = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.startsWith("+91")) return raw.replace(/^\+91[\s-]*/, "");
  if (raw.startsWith("91") && raw.length >= 12) return raw.replace(/^91[\s-]*/, "");
  return raw;
};

const TONES = {
  blue: { bg: "#EFF6FF", border: "#DBEAFE", color: "#2563EB" },
  orange: { bg: "#FFF7ED", border: "#FFEDD5", color: "#EA580C" },
  sky: { bg: "#F0F9FF", border: "#E0F2FE", color: "#0284C7" },
  amber: { bg: "#FFFBEB", border: "#FEF3C7", color: "#D97706" },
  rose: { bg: "#FFF1F2", border: "#FFE4E6", color: "#E11D48" },
};

function MenuItem({ icon: Icon, label, sub, path, tone, last, onPress }) {
  const c = TONES[tone];
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, !last && styles.itemLine, pressed && { backgroundColor: "#F8FAFC" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16, flex: 1 }}>
        <View style={[styles.badge, { backgroundColor: c.bg, borderColor: c.border }]}>
          <Icon size={18} color={c.color} strokeWidth={2.5} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.itemLabel}>{label}</Text>
          {!!sub && <Text style={styles.itemSub}>{sub}</Text>}
        </View>
      </View>
      <ChevronRight size={16} color="#94A3B8" />
    </Pressable>
  );
}

function ConfirmModal({ visible, icon: Icon, title, text, cancelText, okText, busy, onCancel, onOk }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !busy && onCancel()} statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <View style={styles.dialogIcon}>
            <Icon size={24} color="#EF4444" />
          </View>
          <Text style={styles.dialogTitle}>{title}</Text>
          <Text style={styles.dialogText}>{text}</Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Pressable disabled={busy} onPress={onCancel} style={[styles.dialogBtn, { backgroundColor: "#F1F5F9" }, busy && { opacity: 0.5 }]}>
              <Text style={[styles.dialogBtnText, { color: "#334155" }]}>{cancelText}</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={onOk} style={[styles.dialogBtn, { backgroundColor: "#EF4444" }, busy && { opacity: 0.5 }]}>
              <Text style={[styles.dialogBtnText, { color: "#fff" }]}>{okText}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const appName = settings?.appName || "App";
  const [showLogout, setShowLogout] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const handleDelete = async () => {
    if (deletingRef.current) return; // block double submit
    deletingRef.current = true;
    setIsDeleting(true);
    try {
      await customerApi.deleteAccount();
      toast.success("Account deleted successfully.");
      setShowDelete(false);
      logout();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to delete account");
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  const go = (path) => () => router.push(path);
  const avatar = user?.avatar || user?.profileImage;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={6} style={styles.back} accessibilityLabel="Back">
          <ChevronLeft size={18} color="#334155" />
        </Pressable>
        <Text style={styles.title}>{t("myProfile")}</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <View style={styles.identity}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
            <View style={styles.avatarRing}>
              <View style={styles.avatarInner}>
                {avatar ? (
                  <Image source={{ uri: avatar }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                ) : (
                  <Text style={styles.avatarLetter}>{(user?.name || "Customer").trim().charAt(0).toUpperCase()}</Text>
                )}
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{user?.name || "Customer"}</Text>
              <Text style={styles.phone}>+91 {formatIndiaPhone(user?.phone)}</Text>
            </View>
          </View>
          <Pressable onPress={go("/profile/edit")} style={styles.editBtn}>
            <Text style={styles.editText}>Edit</Text>
          </Pressable>
        </View>

        <View style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={styles.groupTitle}>{t("personalAccount")}</Text>
          </View>
          <MenuItem icon={CalendarCheck} label={t("yourOrders")} sub={t("trackReturn")} tone="blue" onPress={go("/orders")} />
          <MenuItem icon={CreditCard} label={t("transactions") || "Order Transactions"} sub={t("viewPayments")} tone="orange" onPress={go("/transactions")} />
          <MenuItem icon={Wallet} label={t("wallet")} sub={t("balanceRefunds")} tone="sky" onPress={go("/wallet")} />
          <MenuItem icon={MapPinned} label={t("savedAddresses")} sub={t("manageLocations")} tone="amber" onPress={go("/addresses")} />
          <MenuItem icon={Heart} label={t("wishlist")} sub={t("savedItems")} tone="rose" onPress={go("/wishlist")} />
          <MenuItem icon={LifeBuoy} label={t("helpSupport")} tone="orange" onPress={go("/help")} />
          <MenuItem icon={ShieldCheck} label={t("privacy")} tone="blue" onPress={go("/privacy")} />
          <MenuItem icon={Info} label={t("aboutUs")} tone="orange" last onPress={go("/about")} />
        </View>

        <Pressable onPress={() => setShowLogout(true)} style={styles.logoutBtn}>
          <LogOut size={18} color="#475569" />
          <Text style={styles.logoutText}>{t("signOut")}</Text>
        </Pressable>

        <Pressable onPress={() => setShowDelete(true)} style={styles.deleteBtn}>
          <AlertTriangle size={18} color="#EF4444" />
          <Text style={styles.deleteText}>Delete Account</Text>
        </Pressable>

        <Text style={styles.version}>VERSION 2.4.0 • {String(appName).toUpperCase()}</Text>
      </ScrollView>

      <ConfirmModal
        visible={showLogout}
        icon={LogOut}
        title={t("signOutTitle")}
        text={t("signOutConfirm")}
        cancelText={t("cancel")}
        okText={t("yesSignOut")}
        onCancel={() => setShowLogout(false)}
        onOk={() => {
          setShowLogout(false);
          logout();
        }}
      />
      <ConfirmModal
        visible={showDelete}
        icon={AlertTriangle}
        title="Delete Account?"
        text="Are you sure you want to delete your account? This action cannot be undone. You will be logged out and your profile will become inactive."
        cancelText={t("cancel")}
        okText={isDeleting ? "Deleting..." : "Yes, Delete"}
        busy={isDeleting}
        onCancel={() => setShowDelete(false)}
        onOk={handleDelete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  header: {
    flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: "#F1F5F9",
  },
  back: { padding: 6, marginLeft: -4, borderRadius: 12, backgroundColor: "#F1F5F9" },
  title: { fontFamily: fonts.bold, fontSize: 20, color: "#0F172A", letterSpacing: -0.3 },
  identity: {
    backgroundColor: "#fff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#F1F5F9",
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16,
  },
  avatarRing: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#F97316", padding: 2, borderWidth: 2, borderColor: "#FDBA74" },
  avatarInner: { flex: 1, borderRadius: 28, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarLetter: { fontFamily: fonts.bold, fontSize: 18, color: "#0F172A" },
  name: { fontFamily: fonts.bold, fontSize: 16, color: "#0F172A" },
  phone: { fontFamily: fonts.semibold, fontSize: 12, color: "#64748B", marginTop: 4 },
  editBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: "#FFF7ED", borderWidth: 1, borderColor: "#FFEDD5" },
  editText: { fontFamily: fonts.semibold, fontSize: 14, color: "#EA580C" },
  group: { backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "#F1F5F9" },
  groupHead: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#F8FAFC", borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  groupTitle: { fontFamily: fonts.bold, fontSize: 11, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.8 },
  item: { paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  itemLine: { borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  badge: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  itemLabel: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" },
  itemSub: { fontFamily: fonts.medium, fontSize: 11, color: "#64748B", marginTop: 2 },
  logoutBtn: {
    marginTop: 16, paddingVertical: 14, borderRadius: 16, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff",
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  logoutText: { fontFamily: fonts.bold, fontSize: 15, color: "#334155" },
  deleteBtn: {
    marginTop: 16, paddingVertical: 14, borderRadius: 16, borderWidth: 1, borderColor: "#FECACA", backgroundColor: "rgba(254,242,242,0.6)",
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  deleteText: { fontFamily: fonts.bold, fontSize: 15, color: "#DC2626" },
  version: { textAlign: "center", marginTop: 16, fontFamily: fonts.bold, fontSize: 10, color: "#94A3B8", letterSpacing: 0.8 },
  overlay: { flex: 1, backgroundColor: "rgba(15,23,42,0.4)", alignItems: "center", justifyContent: "center", padding: 16 },
  dialog: { backgroundColor: "#fff", width: "100%", maxWidth: 384, borderRadius: 24, padding: 24 },
  dialogIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: "#FEF2F2", alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 16 },
  dialogTitle: { fontFamily: fonts.black, fontSize: 20, color: "#0F172A", textAlign: "center", marginBottom: 8 },
  dialogText: { fontFamily: fonts.medium, fontSize: 14, color: "#64748B", textAlign: "center", marginBottom: 24, lineHeight: 20 },
  dialogBtn: { flex: 1, paddingVertical: 14, borderRadius: 16, alignItems: "center" },
  dialogBtnText: { fontFamily: fonts.bold, fontSize: 15 },
});

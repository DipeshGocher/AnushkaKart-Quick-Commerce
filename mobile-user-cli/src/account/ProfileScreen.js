import { useState, useRef } from "react";
import { View, Text, Pressable, ScrollView, Modal, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ChevronLeft, ChevronRight, LogOut, AlertTriangle,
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

function MenuItem({ label, sub, last, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, !last && styles.itemLine, pressed && { backgroundColor: "#F8FAFC" }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.itemLabel}>{label}</Text>
        {!!sub && <Text style={styles.itemSub}>{sub}</Text>}
      </View>
      <ChevronRight size={19} color="#9AA1AC" />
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
          <ChevronLeft size={18} color="#2875E8" />
        </Pressable>
        <Text style={styles.title}>{t("myProfile")}</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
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
          <MenuItem label={t("yourOrders")} sub={t("trackReturn")} onPress={go("/orders")} />
          <MenuItem label={t("transactions") || "Order Transactions"} sub={t("viewPayments")} onPress={go("/transactions")} />
          <MenuItem label={t("wallet")} sub={t("balanceRefunds")} onPress={go("/wallet")} />
          <MenuItem label={t("savedAddresses")} sub={t("manageLocations")} onPress={go("/addresses")} />
          <MenuItem label={t("wishlist")} sub={t("savedItems")} onPress={go("/wishlist")} />
          <MenuItem label={t("helpSupport")} onPress={go("/help")} />
          <MenuItem label={t("privacy")} onPress={go("/privacy")} />
          <MenuItem label={t("aboutUs")} last onPress={go("/about")} />
        </View>

        <View style={{ paddingHorizontal: 16 }}>
        <Pressable onPress={() => setShowLogout(true)} style={styles.logoutBtn}>
          <LogOut size={18} color="#475569" />
          <Text style={styles.logoutText}>{t("signOut")}</Text>
        </Pressable>

        <Pressable onPress={() => setShowDelete(true)} style={styles.deleteBtn}>
          <AlertTriangle size={18} color="#EF4444" />
          <Text style={styles.deleteText}>Delete Account</Text>
        </Pressable>

        <Text style={styles.version}>VERSION 2.4.0 • {String(appName).toUpperCase()}</Text>
        </View>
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
  // Matches the live web profile page (ProfilePage.jsx + the .customer-profile-page rules in customer-theme.css).
  root: { flex: 1, backgroundColor: "#fff" },
  header: {
    flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", paddingHorizontal: 16, minHeight: 56,
    borderBottomWidth: 1, borderBottomColor: "#EDF0F3",
  },
  back: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: "#E2E8F0", alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.bold, fontSize: 17.6, color: "#0F172A" },
  identity: {
    backgroundColor: "#fff", minHeight: 132, paddingVertical: 22, paddingHorizontal: 22, borderBottomWidth: 1, borderBottomColor: "#ECEEF1",
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
  },
  avatarRing: { width: 72, height: 72, borderRadius: 36, backgroundColor: "#2875E8" },
  avatarInner: { flex: 1, borderRadius: 36, backgroundColor: "#2875E8", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarLetter: { fontFamily: fonts.bold, fontSize: 28, color: "#fff" },
  name: { fontFamily: fonts.bold, fontSize: 19, color: "#111827" },
  phone: { fontFamily: fonts.regular, fontSize: 13, color: "#7B818B", marginTop: 4 },
  editBtn: { paddingHorizontal: 10, paddingVertical: 10 },
  editText: { fontFamily: fonts.bold, fontSize: 15, color: "#2875E8" },
  group: { backgroundColor: "#fff" },
  groupHead: { paddingHorizontal: 22, paddingVertical: 8, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#ECEEF1" },
  groupTitle: { fontFamily: fonts.bold, fontSize: 10, color: "#667085", textTransform: "uppercase", letterSpacing: 0.6 },
  item: { minHeight: 72, paddingHorizontal: 22, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  itemLine: { borderBottomWidth: 1, borderBottomColor: "#ECEEF1" },
  itemLabel: { fontFamily: fonts.semibold, fontSize: 15, color: "#171B25" },
  itemSub: { fontFamily: fonts.regular, fontSize: 13, color: "#68707D", marginTop: 3 },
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

import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertTriangle, Banknote, Bike, ChevronDown, ChevronRight, ChevronUp, ClipboardCheck, CreditCard, LifeBuoy, LogOut, ScrollText, Shield, ShieldCheck, User, Wallet } from "lucide-react-native";
import Page from "../components/Page";
import DeliveryFooter from "../components/DeliveryFooter";
import RiderAvatar from "../components/RiderAvatar";
import { Dialog } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import { useAuth } from "../auth/AuthContext";
import { toast } from "../utils/toast";
import { apiMessage } from "../utils/format";
import { colors, fonts, headerGradient } from "../theme";

const MENU = [
  { icon: User, label: "Personal Details", sub: "Name, Address, Email", path: "/profile/personal-details", bg: "rgba(238,238,255,0.8)", border: "rgba(102,102,255,0.2)", fg: "#6666FF" },
  { icon: ClipboardCheck, label: "Document Verification", sub: "View and update your documents", path: "/profile/documents", bg: "rgba(250,245,255,0.8)", border: "rgba(243,232,255,0.7)", fg: "#7E22CE" },
  { icon: Bike, label: "Vehicle Information", sub: "Bike & Driving License", path: "/profile/vehicle-info", bg: "rgba(238,238,255,0.8)", border: "rgba(102,102,255,0.2)", fg: "#6666FF" },
  { icon: CreditCard, label: "Bank Account", sub: "Manage your linked bank account", path: "/profile/bank-account", bg: "rgba(255,251,235,0.8)", border: "rgba(254,243,199,0.7)", fg: "#B45309" },
  { icon: Wallet, label: "Money Request", sub: "Withdraw your earnings", path: "/profile/withdrawals", bg: "rgba(240,253,250,0.8)", border: "rgba(204,251,241,0.7)", fg: "#0F766E" },
  { icon: Banknote, label: "COD Cash & Payments", sub: "Cash in hand, collected payments & deposits", path: "/cod-cash", bg: "rgba(236,253,245,0.8)", border: "rgba(209,250,229,0.7)", fg: "#047857" },
  { icon: ShieldCheck, label: "Emergency & Safety", sub: "Instant SOS alert, Emergency contacts & Helplines", path: "/profile/safety-privacy", bg: "rgba(254,242,242,0.8)", border: "rgba(254,226,226,0.7)", fg: "#B91C1C" },
  { icon: LifeBuoy, label: "Help & Support", sub: "FAQs, Chat support", path: "/profile/help-support", bg: "rgba(236,253,245,0.8)", border: "rgba(209,250,229,0.7)", fg: "#047857" },
  { icon: ScrollText, label: "Terms & Conditions", sub: "Delivery Partner Agreement & Policies", path: "/terms", bg: "rgba(238,242,255,0.8)", border: "rgba(224,231,255,0.7)", fg: "#4338CA" },
  { icon: Shield, label: "Privacy Policy", sub: "Location tracking & Rider data protection", path: "/privacy", bg: "rgba(239,246,255,0.8)", border: "rgba(219,234,254,0.7)", fg: "#1D4ED8" },
];

export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const [faqs, setFaqs] = useState([]);
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    deliveryApi
      .getFaqs({ category: "Delivery", status: "published" })
      .then((res) => alive && setFaqs(res.data.results || []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const deleteAccount = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deliveryApi.deleteAccount();
      toast.success("Account deleted successfully.");
      setShowDelete(false);
      logout();
    } catch (e) {
      toast.error(apiMessage(e, "Failed to delete account"));
      setDeleting(false);
    }
  };

  const header = (
    <LinearGradient {...headerGradient} style={[s.header, { paddingTop: Math.max(24, insets.top + 8) }]}>
      <Text style={s.title}>Profile</Text>
      <View style={s.who}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16, flex: 1 }}>
          <View style={s.avatarBox}>
            <RiderAvatar src={user?.profileImage || user?.avatar} size={54} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{user?.name || "Delivery Partner"}</Text>
            <Text style={s.role}>Delivery Partner</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={s.rating}>{user?.rating || "4.8"}</Text>
          <Text style={{ color: "#FACC15", fontSize: 14 }}>★</Text>
        </View>
      </View>
    </LinearGradient>
  );

  return (
    <Page header={header} bg="#f1f4f8">
      <View style={{ padding: 24, gap: 24 }}>
        <View style={{ gap: 12 }}>
          {MENU.map((m) => (
            <Pressable key={m.path} onPress={() => router.push(m.path)} style={s.item} accessibilityRole="button">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
                <View style={[s.badge, { backgroundColor: m.bg, borderColor: m.border }]}>
                  <m.icon size={18} color={m.fg} strokeWidth={2.5} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>{m.label}</Text>
                  <Text style={s.sub}>{m.sub}</Text>
                </View>
              </View>
              <ChevronRight size={16} color={colors.slate400} />
            </Pressable>
          ))}
        </View>

        <View style={s.faqBox}>
          <Text style={s.faqTitle}>DELIVERY PARTNER FAQS</Text>
          {faqs.length > 0 ? faqs.map((f, i) => <FaqItem key={f._id || i} q={f.question} a={f.answer} first={i === 0} />) : <Text style={s.noFaq}>No FAQs available</Text>}
        </View>

        <View style={{ gap: 12, paddingBottom: 8 }}>
          <Pressable onPress={() => logout()} style={s.logout} accessibilityRole="button">
            <LogOut size={20} color="#EF4444" />
            <Text style={s.logoutText}>Logout</Text>
          </Pressable>
          <Pressable onPress={() => setShowDelete(true)} style={[s.logout, s.del]} accessibilityRole="button">
            <AlertTriangle size={20} color="#EF4444" />
            <Text style={s.logoutText}>Delete Account</Text>
          </Pressable>
        </View>
      </View>
      <DeliveryFooter />

      <Dialog
        visible={showDelete}
        onClose={() => !deleting && setShowDelete(false)}
        actions={
          <View style={{ flexDirection: "row", gap: 12, flex: 1 }}>
            <Pressable disabled={deleting} onPress={() => setShowDelete(false)} style={[s.dBtn, { backgroundColor: "#F1F5F9" }, deleting && { opacity: 0.5 }]} accessibilityRole="button">
              <Text style={[s.dBtnText, { color: "#334155" }]}>Cancel</Text>
            </Pressable>
            <Pressable disabled={deleting} onPress={deleteAccount} style={[s.dBtn, { backgroundColor: "#EF4444" }, deleting && { opacity: 0.5 }]} accessibilityRole="button">
              <Text style={[s.dBtnText, { color: "#fff" }]}>{deleting ? "Deleting..." : "Yes, Delete"}</Text>
            </Pressable>
          </View>
        }
      >
        <View style={s.dIcon}><AlertTriangle size={24} color="#EF4444" /></View>
        <Text style={s.dTitle}>Delete Account?</Text>
        <Text style={s.dText}>Are you sure you want to delete your account? This action cannot be undone. You will be logged out and your profile will become inactive.</Text>
      </Dialog>
    </Page>
  );
}

function FaqItem({ q, a, first }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable onPress={() => setOpen((v) => !v)} style={[s.faq, !first && { borderTopWidth: 1, borderTopColor: "#F9FAFB" }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={s.faqQ}>{q}</Text>
        {open ? <ChevronUp size={16} color="#9CA3AF" /> : <ChevronDown size={16} color="#9CA3AF" />}
      </View>
      {open ? <Text style={s.faqA}>{a}</Text> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  header: { paddingBottom: 24, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: "rgba(102,102,255,0.2)" },
  title: { textAlign: "center", fontFamily: fonts.bold, fontSize: 16, color: "#111827", marginBottom: 32, letterSpacing: 0.4 },
  who: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatarBox: { width: 60, height: 60, borderRadius: 30, padding: 2, borderWidth: 1, borderColor: "#F3F4F6", backgroundColor: "#fff", overflow: "hidden", alignItems: "center", justifyContent: "center", elevation: 2 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: "#111827" },
  role: { fontFamily: fonts.medium, fontSize: 13, color: "#9CA3AF", marginTop: 2 },
  rating: { fontFamily: fonts.bold, fontSize: 13, color: "#111827" },
  item: { backgroundColor: "#fff", borderRadius: 16, borderLeftWidth: 4, borderLeftColor: "#F97316", paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", elevation: 1 },
  badge: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 },
  sub: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500, marginTop: 2 },
  faqBox: { backgroundColor: "#fff", borderRadius: 16, borderLeftWidth: 4, borderLeftColor: "#F97316", padding: 16, elevation: 1 },
  faqTitle: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.2, color: "#9CA3AF", marginBottom: 16, paddingHorizontal: 8 },
  noFaq: { textAlign: "center", fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF", paddingVertical: 16 },
  faq: { paddingVertical: 16, paddingHorizontal: 8 },
  faqQ: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: "#374151" },
  faqA: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 19, color: "#6B7280", marginTop: 8 },
  logout: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12, paddingHorizontal: 16 },
  del: { borderWidth: 1, borderColor: "#FEE2E2", borderRadius: 12, backgroundColor: "rgba(254,242,242,0.3)" },
  logoutText: { fontFamily: fonts.medium, fontSize: 14, color: "#EF4444" },
  dIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: "#FEF2F2", alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 16 },
  dTitle: { fontFamily: fonts.black, fontSize: 20, color: "#0F172A", textAlign: "center", marginBottom: 8 },
  dText: { fontFamily: fonts.medium, fontSize: 14, color: "#64748B", textAlign: "center", marginBottom: 24 },
  dBtn: { flex: 1, paddingVertical: 14, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  dBtnText: { fontFamily: fonts.bold, fontSize: 14 },
});

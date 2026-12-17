import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "../components/Img";
import { CheckCircle2, Clock3, ShieldAlert, Store } from "lucide-react-native";
import { useAuth } from "./AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { colors, fonts } from "../theme";

// Seller application status (web: pages/ApplicationPending.jsx). Dark card, same texts.
export default function PendingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { isAuthenticated, user, profileLoading } = useAuth();
  const { settings } = useSettings();
  const appName = settings?.appName || "App";
  const logoUrl = settings?.logoUrl || "";

  const applicationStatus = String(params.applicationStatus || user?.applicationStatus || (user?.isVerified ? "approved" : "pending"));
  const rejectionReason = String(params.rejectionReason || user?.rejectionReason || "");

  if (!profileLoading && isAuthenticated) {
    const approved = user?.isVerified === true && user?.isActive === true && applicationStatus === "approved";
    if (approved) return <Redirect href="/" />;
  }
  const isRejected = applicationStatus === "rejected";

  return (
    <View style={[s.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.card}>
          <View style={s.head}>
            <View style={s.brand}>
              {logoUrl ? <Image source={{ uri: logoUrl }} style={{ width: 28, height: 28 }} contentFit="contain" /> : <Store size={20} color="rgba(255,255,255,0.8)" />}
              <Text style={s.brandText}>{appName} Seller</Text>
            </View>
          </View>
          <View style={[s.pill, { backgroundColor: isRejected ? "rgba(244,63,94,0.2)" : "rgba(251,191,36,0.2)" }]}>
            {isRejected ? <ShieldAlert size={16} color="#FECDD3" /> : <Clock3 size={16} color="#FEF3C7" />}
            <Text style={[s.pillText, { color: isRejected ? "#FECDD3" : "#FEF3C7" }]}>{isRejected ? "Application Rejected" : "Application Pending"}</Text>
          </View>
          <Text style={s.h1}>{isRejected ? "Your seller application needs action." : "Your seller application is under review."}</Text>
          <Text style={s.p}>
            {isRejected
              ? "You cannot access the seller dashboard yet. Please contact admin support and re-submit with the required details."
              : "Dashboard access unlocks automatically once admin approves your account."}
          </Text>
          {rejectionReason ? (
            <View style={s.reason}>
              <Text style={s.reasonLabel}>Reason</Text>
              <Text style={s.reasonText}>{rejectionReason}</Text>
            </View>
          ) : null}
          {!isRejected ? (
            <View style={s.ok}>
              <CheckCircle2 size={20} color="#34D399" />
              <Text style={s.okText}>Approval usually takes less than 24 hours. You can return to login and try again later.</Text>
            </View>
          ) : null}
          <Pressable style={s.btn} onPress={() => router.replace("/auth")}>
            <Text style={s.btnText}>Back To Seller Login</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#020617" },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 16 },
  card: { backgroundColor: "#0F172A", borderRadius: 24, borderWidth: 1, borderColor: "#334155", padding: 24 },
  head: { flexDirection: "row", marginBottom: 16 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(255,255,255,0.05)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  brandText: { fontFamily: fonts.bold, fontSize: 14, color: "rgba(255,255,255,0.9)" },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginBottom: 20 },
  pillText: { fontFamily: fonts.black, fontSize: 11, textTransform: "uppercase", letterSpacing: 1.5 },
  h1: { fontFamily: fonts.black, fontSize: 28, lineHeight: 34, color: colors.white },
  p: { marginTop: 14, fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, color: "rgba(226,232,240,0.9)" },
  reason: { marginTop: 22, borderRadius: 16, borderWidth: 1, borderColor: "rgba(253,164,175,0.25)", backgroundColor: "rgba(251,113,133,0.1)", padding: 14 },
  reasonLabel: { fontFamily: fonts.black, fontSize: 11, color: "#FFE4E6", textTransform: "uppercase", letterSpacing: 1.5 },
  reasonText: { marginTop: 4, fontFamily: fonts.medium, fontSize: 14, color: "#FFE4E6" },
  ok: { marginTop: 22, flexDirection: "row", gap: 12, borderRadius: 16, borderWidth: 1, borderColor: "rgba(52,211,153,0.3)", backgroundColor: "rgba(16,185,129,0.1)", padding: 14 },
  okText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: "#A7F3D0" },
  btn: { marginTop: 28, backgroundColor: colors.white, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnText: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
});

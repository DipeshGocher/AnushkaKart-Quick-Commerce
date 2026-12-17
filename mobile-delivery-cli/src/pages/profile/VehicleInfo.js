import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { Image } from "../../components/Img";
import { AlertCircle, Bike, Calendar, CheckCircle2, ChevronRight, Clock, ExternalLink, Eye, FileText, Headphones, MapPin, ShieldCheck } from "lucide-react-native";
import Page from "../../components/Page";
import SubHeader from "../../components/SubHeader";
import { Dialog } from "../../components/ui";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { useSettings } from "../../settings/SettingsContext";
import { toast } from "../../utils/toast";
import { colors, fonts } from "../../theme";

const vehicleLabel = (type) => {
  const n = String(type || "bike").toLowerCase().trim();
  if (n === "scooter") return "Two-Wheeler (Scooter)";
  if (n === "cycle") return "Bicycle / Electric Cycle";
  return "Two-Wheeler (Motorcycle / Bike)";
};

export default function VehicleInfo() {
  const router = useRouter();
  const { user: authUser } = useAuth();
  const { settings } = useSettings();
  const appName = settings?.appName || "Anushka Connect";
  const [profile, setProfile] = useState(authUser || null);
  const [showDl, setShowDl] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (authUser) setProfile((prev) => ({ ...prev, ...authUser }));
    let alive = true;
    deliveryApi
      .getProfile()
      .then((res) => {
        const data = res.data?.result || res.data?.delivery || res.data;
        if (alive && data && typeof data === "object") setProfile(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [authUser]);

  const fleetId = profile?._id || profile?.id ? `RD-${String(profile?._id || profile?.id).slice(-6).toUpperCase()}` : "RD-DELIVERY";
  const joinDate = profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Active Fleet";
  const area = profile?.currentArea || profile?.address || "Assigned Operational Hub";
  const dlNumber = profile?.drivingLicenseNumber || "Not Available";
  const dlUrl = profile?.documents?.drivingLicense || profile?.drivingLicense || profile?.documents?.dl || null;
  const verified = Boolean(profile?.isVerified);

  const openDl = () => {
    if (!dlUrl) return toast.info("Driving license file was not uploaded during signup. Please visit Partner Support to update.");
    setImgError(false);
    setShowDl(true);
  };

  return (
    <Page header={<SubHeader title="Vehicle Information" />} bg="#f1f4f8">
      <View style={{ padding: 16, gap: 24 }}>
        <LinearGradient colors={["#0F172A", "#1E293B", "#1E1B4B"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
          <View style={s.glow} />
          <View style={s.heroTop}>
            <View style={{ flex: 1 }}>
              <View style={s.tags}>
                <View style={s.reg}><Text style={s.regText}>REGISTERED VEHICLE</Text></View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <View style={s.liveDot} />
                  <Text style={s.fleet}>Fleet Active</Text>
                </View>
              </View>
              <Text style={s.plate}>{profile?.vehicleNumber || "Registration Pending"}</Text>
              <Text style={s.vtype}>{vehicleLabel(profile?.vehicleType)}</Text>
            </View>
            <View style={s.bike}><Bike size={28} color="#fff" /></View>
          </View>
          <View style={s.grid}>
            <View style={{ flex: 1 }}>
              <Text style={s.gLabel}>OPERATIONAL HUB / AREA</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <MapPin size={12} color="#8888FF" />
                <Text style={s.gVal} numberOfLines={1}>{area}</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.gLabel}>FLEET PARTNER ID</Text>
              <Text style={s.fid}>{fleetId}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                <Calendar size={10} color="#64748B" />
                <Text style={s.since}>Since {joinDate}</Text>
              </View>
            </View>
          </View>
        </LinearGradient>

        <View>
          <View style={s.secHead}>
            <Text style={s.secTitle}>Vehicle Documents</Text>
            <Text style={s.secSub}>Required for On-Road Duty</Text>
          </View>
          <View style={{ gap: 12 }}>
            <View style={s.dl}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 12, flex: 1 }}>
                  <View style={s.dlIcon}><FileText size={22} color={colors.primary} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.dlTitle}>Driving License (DL)</Text>
                    <Text style={s.dlNum}>{dlNumber}</Text>
                    {dlUrl ? (
                      <View style={s.photo}><CheckCircle2 size={12} color="#10B981" /><Text style={s.photoOk}>Photo on Record</Text></View>
                    ) : (
                      <Text style={s.noFile}>No file uploaded</Text>
                    )}
                  </View>
                </View>
                {verified ? (
                  <View style={[s.status, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
                    <ShieldCheck size={12} color="#059669" />
                    <Text style={[s.statusText, { color: "#047857" }]}>VERIFIED</Text>
                  </View>
                ) : (
                  <View style={[s.status, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }]}>
                    <Clock size={12} color="#D97706" />
                    <Text style={[s.statusText, { color: "#B45309" }]}>UNDER REVIEW</Text>
                  </View>
                )}
              </View>
              <View style={s.dlFoot}>
                <Text style={s.dlFootText}>Official Road Verification</Text>
                <Pressable onPress={openDl} style={s.viewBtn} accessibilityRole="button">
                  <Eye size={13} color={colors.primary} />
                  <Text style={s.viewBtnText}>View Uploaded DL</Text>
                </Pressable>
              </View>
            </View>

            <Pressable onPress={() => router.push("/profile/documents")} style={s.idTile} accessibilityRole="button">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                <View style={s.idIcon}><FileText size={18} color="#9333EA" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.idTitle} numberOfLines={1}>Identity Documents (Aadhar & PAN)</Text>
                  <Text style={s.idSub} numberOfLines={1}>View linked identity verification proofs</Text>
                </View>
              </View>
              <ChevronRight size={18} color={colors.slate400} />
            </Pressable>
          </View>
        </View>

        <View style={s.note}>
          <AlertCircle size={20} color={colors.primary} style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.noteTitle}>Need to change vehicle or license details?</Text>
            <Text style={s.noteText}>
              For security and road safety compliance, your vehicle registration and license cannot be edited directly from the app. Please visit your nearest {appName} Partner Center with original documents or contact Support.
            </Text>
            <Pressable onPress={() => router.push("/profile/help-support")} style={s.contact} accessibilityRole="button">
              <Headphones size={13} color={colors.primary} />
              <Text style={s.contactText}>Contact Partner Support</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Dialog
        visible={showDl}
        onClose={() => setShowDl(false)}
        actions={
          <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
            {dlUrl ? (
              <Pressable onPress={() => Linking.openURL(dlUrl).catch(() => toast.error("Could not open the file."))} style={[s.mBtn, { borderWidth: 1, borderColor: "#E2E8F0" }]} accessibilityRole="button">
                <ExternalLink size={13} color={colors.slate700} />
                <Text style={[s.mBtnText, { color: colors.slate700 }]}>Open in Browser</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setShowDl(false)} style={[s.mBtn, { backgroundColor: colors.primary }]} accessibilityRole="button">
              <Text style={[s.mBtnText, { color: "#fff" }]}>Close</Text>
            </Pressable>
          </View>
        }
      >
        <View style={s.mHead}>
          <View style={s.dlIcon}><FileText size={18} color={colors.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.mTitle}>Driving License Preview</Text>
            <Text style={s.mNum}>{dlNumber}</Text>
          </View>
        </View>
        <View style={s.mBody}>
          {imgError || !dlUrl ? (
            <View style={{ alignItems: "center", padding: 24 }}>
              <AlertCircle size={36} color={colors.slate400} />
              <Text style={s.mErr}>Preview Not Available</Text>
              <Text style={s.mErrSub}>Unable to display image. You can try opening it in a new window.</Text>
            </View>
          ) : (
            <Image source={{ uri: dlUrl }} style={{ width: "100%", height: 260 }} contentFit="contain" onError={() => setImgError(true)} />
          )}
        </View>
      </Dialog>
    </Page>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: 16, padding: 20, overflow: "hidden", elevation: 6 },
  glow: { position: "absolute", top: 0, right: 0, width: 144, height: 144, borderRadius: 72, backgroundColor: "rgba(102,102,255,0.15)" },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 },
  tags: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" },
  reg: { backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  regText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: "#A5B4FC" },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#34D399" },
  fleet: { fontFamily: fonts.semibold, fontSize: 10, color: "#34D399" },
  plate: { fontFamily: fonts.black, fontSize: 24, letterSpacing: 0.6, color: "#fff" },
  vtype: { fontFamily: fonts.medium, fontSize: 12, color: "#CBD5E1", marginTop: 2 },
  bike: { backgroundColor: "rgba(255,255,255,0.1)", padding: 12, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  grid: { flexDirection: "row", gap: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)" },
  gLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: "#94A3B8", marginBottom: 4 },
  gVal: { fontFamily: fonts.semibold, fontSize: 12, color: "#fff", flexShrink: 1 },
  fid: { fontFamily: fonts.bold, fontSize: 12, color: "#A5B4FC" },
  since: { fontFamily: fonts.regular, fontSize: 10, color: "#94A3B8" },
  secHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingHorizontal: 4 },
  secTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#111827" },
  secSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 },
  dl: { padding: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", borderRadius: 16, backgroundColor: "#fff", elevation: 1 },
  dlIcon: { padding: 10, borderRadius: 12, backgroundColor: "#EEF2FF", alignSelf: "flex-start" },
  dlTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
  dlNum: { fontFamily: fonts.semibold, fontSize: 12, color: "#374151", marginTop: 2 },
  photo: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  photoOk: { fontFamily: fonts.medium, fontSize: 11, color: "#059669" },
  noFile: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400, marginTop: 6 },
  status: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, alignSelf: "flex-start" },
  statusText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.5 },
  dlFoot: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.slate100, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dlFootText: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  viewBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "#C7D2FE", backgroundColor: "#fff" },
  viewBtnText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.primary },
  idTile: { padding: 14, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", borderRadius: 16, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, elevation: 1 },
  idIcon: { padding: 8, borderRadius: 12, backgroundColor: "#FAF5FF" },
  idTitle: { fontFamily: fonts.bold, fontSize: 12, color: "#111827" },
  idSub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500, marginTop: 2 },
  note: { flexDirection: "row", gap: 12, backgroundColor: "#EEF2FF", borderWidth: 1, borderColor: "#E0E7FF", borderRadius: 16, padding: 16 },
  noteTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate900, marginBottom: 4 },
  noteText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: colors.slate600 },
  contact: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, backgroundColor: "#fff", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "#C7D2FE" },
  contactText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  mHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  mTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  mNum: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 },
  mBody: { backgroundColor: "rgba(15,23,42,0.05)", borderRadius: 12, minHeight: 200, alignItems: "center", justifyContent: "center", padding: 8 },
  mErr: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate700, marginTop: 8 },
  mErrSub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400, marginTop: 4, textAlign: "center" },
  mBtn: { flex: 1, height: 36, borderRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  mBtnText: { fontFamily: fonts.semibold, fontSize: 12 },
});

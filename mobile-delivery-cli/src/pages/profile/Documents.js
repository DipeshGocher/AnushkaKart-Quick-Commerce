import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "../../native/documentPicker";
import { Image } from "../../components/Img";
import { AlertCircle, Bike, Camera, CheckCircle2, Clock, ExternalLink, Eye, FileText, Image as ImageIcon, Info, ShieldCheck, UploadCloud } from "lucide-react-native";
import Page from "../../components/Page";
import SubHeader from "../../components/SubHeader";
import { Dialog, Sheet } from "../../components/ui";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { useSettings } from "../../settings/SettingsContext";
import { fileField, pickImages, takePhoto, settle } from "../../utils/pickImages";
import { toast } from "../../utils/toast";
import { apiMessage } from "../../utils/format";
import { colors, fonts } from "../../theme";
import useLiveRefresh from "../../live/useLiveRefresh";

const MAX = 10 * 1024 * 1024;
const VALID = ["image/jpeg", "image/png", "image/webp", "image/jpg", "application/pdf"];

export default function Documents() {
  const { user: authUser } = useAuth();
  const { settings } = useSettings();
  const appName = settings?.appName || "Anushka Connect";
  const [profile, setProfile] = useState(authUser || null);
  const [chooser, setChooser] = useState(null); // { docType, title }
  const [uploading, setUploading] = useState(null); // docType being uploaded
  const [preview, setPreview] = useState(null);
  const [imgError, setImgError] = useState(false);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await deliveryApi.getProfile();
      const data = res.data?.result || res.data?.delivery || res.data;
      if (data && typeof data === "object") setProfile(data);
    } catch {
      /* keep the copy we have */
    }
  }, []);

  useEffect(() => {
    if (authUser) setProfile((prev) => ({ ...prev, ...authUser }));
    fetchProfile();
  }, [authUser, fetchProfile]);
  useLiveRefresh(fetchProfile, { topics: ["activity", "catalog"] });

  const upload = async (docType, title, file) => {
    if (!file) return;
    if (file.size && file.size > MAX) return toast.error("File size must be less than 10MB");
    if (!VALID.includes(String(file.type || "").toLowerCase())) return toast.error("Please select a valid image (JPG, PNG, WEBP) or PDF file");
    setUploading(docType);
    toast.info(`Uploading ${title}...`);
    try {
      const fd = new FormData();
      fd.append("docType", docType);
      fd.append("file", fileField(file));
      const res = await deliveryApi.uploadDocument(fd);
      const url = res.data?.result?.url || res.data?.url;
      toast.success(`${title} uploaded successfully!`);
      setProfile((prev) => ({ ...prev, documents: { ...(prev?.documents || {}), [docType]: url } }));
      fetchProfile();
    } catch (e) {
      toast.error(apiMessage(e, `Failed to upload ${title}`));
    } finally {
      setUploading(null);
    }
  };

  const choose = async (kind) => {
    const target = chooser;
    setChooser(null);
    if (!target) return;
    try {
      let file = null;
      if (kind === "camera") file = await takePhoto({ maxBytes: MAX });
      else if (kind === "gallery") {
        const list = await pickImages({ limit: 1, maxBytes: MAX });
        if (list.tooBig?.length) return toast.error("File size must be less than 10MB");
        file = list[0] || null;
      } else {
        await settle();
        const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
        if (r.canceled) return;
        const a = r.assets?.[0];
        if (a) file = { uri: a.uri, name: a.name || `document-${Date.now()}.pdf`, type: a.mimeType || "application/pdf", size: a.size || 0 };
      }
      if (file) await upload(target.docType, target.title, file);
    } catch (e) {
      toast.error(e?.code === "camera-denied" ? "Camera is blocked. Allow Camera for this app in your phone Settings." : e?.code === "too-big" ? "File size must be less than 10MB" : "Could not open the file.");
    }
  };

  const isCycle = profile?.vehicleType === "cycle";
  const verified = Boolean(profile?.isVerified);
  const items = [
    { docType: "aadhar", title: "Aadhar Card", subtitle: "Government Identity Proof", number: "12-Digit UIDAI Identity", url: profile?.documents?.aadhar || null },
    { docType: "pan", title: "PAN Card", subtitle: "Tax Identification Proof", number: "10-Character Income Tax PAN", url: profile?.documents?.pan || null },
    {
      docType: "drivingLicense",
      title: "Driving License (DL)",
      subtitle: isCycle ? "Exempted (Bicycle Delivery Fleet)" : "Two-Wheeler Road Compliance",
      number: profile?.drivingLicenseNumber || (isCycle ? "Not Applicable" : "DL Number on Record"),
      url: profile?.documents?.drivingLicense || profile?.drivingLicense || null,
      isCycle,
    },
  ];

  const openPreview = (doc) => {
    if (!doc.url) return toast.info(`No file uploaded for ${doc.title}. Please upload a document.`);
    setImgError(false);
    setPreview(doc);
  };
  const openUrl = (url) => Linking.openURL(url).catch(() => toast.error("Could not open the file."));

  const header = <SubHeader title="My Documents" />;

  return (
    <Page header={header} bg="#f1f4f8">
      <View style={{ padding: 16, gap: 16 }}>
        <View style={[s.banner, verified ? { backgroundColor: "rgba(236,253,245,0.7)", borderColor: "#A7F3D0" } : { backgroundColor: "rgba(255,251,235,0.7)", borderColor: "#FDE68A" }]}>
          {verified ? <ShieldCheck size={24} color="#059669" /> : <Clock size={24} color="#D97706" />}
          <View style={{ flex: 1 }}>
            <Text style={[s.bTitle, { color: verified ? "#064E3B" : "#78350F" }]}>{verified ? "ACCOUNT VERIFIED & APPROVED" : "DOCUMENTS UNDER VERIFICATION"}</Text>
            <Text style={s.bText}>
              {verified
                ? `All your submitted KYC documents have been reviewed and approved by the ${appName} fleet team.`
                : "Your submitted documents are currently being vetted by the fleet compliance team. You can re-upload if any document is unclear."}
            </Text>
          </View>
        </View>

        {items.map((doc) => {
          const hasFile = Boolean(doc.url);
          const busy = uploading === doc.docType;
          return (
            <View key={doc.docType} style={s.doc}>
              <View style={s.docTop}>
                <View style={{ flexDirection: "row", gap: 12, flex: 1 }}>
                  <View style={s.icon}>{doc.isCycle ? <Bike size={22} color={colors.primary} /> : <FileText size={22} color={colors.primary} />}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.dTitle} numberOfLines={1}>{doc.title}</Text>
                    <Text style={s.dSub}>{doc.subtitle}</Text>
                    <Text style={s.dNum}>{doc.number}</Text>
                  </View>
                </View>
                {doc.isCycle ? (
                  <View style={[s.status, { backgroundColor: colors.slate100, borderColor: colors.slate200 }]}><Text style={[s.statusText, { color: colors.slate600 }]}>EXEMPTED</Text></View>
                ) : verified ? (
                  <View style={[s.status, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}><ShieldCheck size={12} color="#059669" /><Text style={[s.statusText, { color: "#047857" }]}>VERIFIED</Text></View>
                ) : (
                  <View style={[s.status, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }]}><Clock size={12} color="#D97706" /><Text style={[s.statusText, { color: "#B45309" }]}>UNDER REVIEW</Text></View>
                )}
              </View>

              <View style={s.fileRow}>
                <Text style={s.fileLabel}>File Status:</Text>
                {hasFile ? (
                  <View style={s.fileSt}><CheckCircle2 size={13} color="#10B981" /><Text style={[s.fileText, { color: "#059669" }]}>Document on File</Text></View>
                ) : (
                  <View style={s.fileSt}><AlertCircle size={13} color="#F43F5E" /><Text style={[s.fileText, { color: "#F43F5E" }]}>{doc.isCycle ? "Not required for cycle" : "No file uploaded"}</Text></View>
                )}
              </View>

              <View style={s.actions}>
                {hasFile ? (
                  <>
                    <Pressable onPress={() => openPreview(doc)} style={[s.act, { borderColor: colors.slate200 }]} accessibilityRole="button">
                      <Eye size={13} color={colors.slate500} />
                      <Text style={[s.actText, { color: colors.slate700 }]}>View File</Text>
                    </Pressable>
                    <Pressable onPress={() => setChooser({ docType: doc.docType, title: doc.title })} disabled={Boolean(uploading)} style={[s.act, { borderColor: "#C7D2FE" }, uploading && { opacity: 0.6 }]} accessibilityRole="button">
                      {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <UploadCloud size={13} color={colors.primary} />}
                      <Text style={[s.actText, { color: colors.primary }]}>{busy ? "Uploading..." : "Update"}</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable onPress={() => setChooser({ docType: doc.docType, title: doc.title })} disabled={Boolean(uploading)} style={[s.act, { backgroundColor: colors.primary, borderColor: colors.primary }, uploading && { opacity: 0.6 }]} accessibilityRole="button">
                    {busy ? <ActivityIndicator size="small" color="#fff" /> : <UploadCloud size={14} color="#fff" />}
                    <Text style={[s.actText, { color: "#fff" }]}>{busy ? "Uploading..." : `Upload ${doc.title}`}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}

        <View style={s.guide}>
          <Info size={20} color={colors.primary} style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.gTitle}>Document Upload Guidelines:</Text>
            {["Ensure all 4 corners of the original document are clearly visible.", "Avoid camera glare or blurry photos so details remain legible.", "Supported file formats: JPG, PNG, WEBP, or PDF (up to 10MB)."].map((t) => (
              <Text key={t} style={s.gItem}>• {t}</Text>
            ))}
          </View>
        </View>
      </View>

      <Sheet visible={Boolean(chooser)} onClose={() => setChooser(null)} title={chooser?.title || "Upload"}>
        <View style={{ gap: 10, paddingBottom: 8 }}>
          <Pressable onPress={() => choose("camera")} style={s.choice} accessibilityRole="button"><Camera size={18} color="#334155" /><Text style={s.choiceText}>Take a photo</Text></Pressable>
          <Pressable onPress={() => choose("gallery")} style={s.choice} accessibilityRole="button"><ImageIcon size={18} color="#334155" /><Text style={s.choiceText}>Choose from gallery</Text></Pressable>
          <Pressable onPress={() => choose("pdf")} style={s.choice} accessibilityRole="button"><FileText size={18} color="#334155" /><Text style={s.choiceText}>Choose a PDF file</Text></Pressable>
        </View>
      </Sheet>

      <Dialog
        visible={Boolean(preview)}
        onClose={() => setPreview(null)}
        actions={
          <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
            {preview?.url ? (
              <Pressable onPress={() => openUrl(preview.url)} style={[s.mBtn, { borderWidth: 1, borderColor: colors.slate200 }]} accessibilityRole="button">
                <ExternalLink size={13} color={colors.slate700} />
                <Text style={[s.mBtnText, { color: colors.slate700 }]}>Open in Browser</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setPreview(null)} style={[s.mBtn, { backgroundColor: colors.primary }]} accessibilityRole="button"><Text style={[s.mBtnText, { color: "#fff" }]}>Close</Text></Pressable>
          </View>
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <View style={s.icon}><FileText size={18} color={colors.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.mTitle}>{preview?.title}</Text>
            <Text style={s.mNum}>{preview?.number}</Text>
          </View>
        </View>
        <View style={s.mBody}>
          {imgError || !preview?.url ? (
            <View style={{ alignItems: "center", padding: 24 }}>
              <AlertCircle size={36} color={colors.slate400} />
              <Text style={s.mErr}>Preview Not Available</Text>
              <Text style={s.mErrSub}>Unable to render inline preview. Please try opening in browser.</Text>
            </View>
          ) : preview.url.toLowerCase().endsWith(".pdf") ? (
            <View style={{ alignItems: "center", padding: 24 }}>
              <FileText size={48} color={colors.primary} />
              <Text style={s.mErr}>PDF Document Ready</Text>
              <Text style={s.mErrSub}>Tap below to view or download the complete PDF file.</Text>
              <Pressable onPress={() => openUrl(preview.url)} style={s.pdfBtn} accessibilityRole="button"><ExternalLink size={13} color="#fff" /><Text style={s.pdfBtnText}>Open PDF Document</Text></Pressable>
            </View>
          ) : (
            <Image source={{ uri: preview.url }} style={{ width: "100%", height: 260 }} contentFit="contain" onError={() => setImgError(true)} />
          )}
        </View>
      </Dialog>
    </Page>
  );
}

const s = StyleSheet.create({
  banner: { flexDirection: "row", gap: 12, padding: 16, borderRadius: 16, borderWidth: 1 },
  bTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6 },
  bText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: colors.slate600, marginTop: 2 },
  doc: { padding: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", borderRadius: 16, backgroundColor: "#fff", elevation: 1 },
  docTop: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 12 },
  icon: { padding: 10, borderRadius: 12, backgroundColor: "#EEF2FF", alignSelf: "flex-start" },
  dTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
  dSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 2 },
  dNum: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate700, marginTop: 4 },
  status: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, alignSelf: "flex-start" },
  statusText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.5 },
  fileRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "rgba(248,250,252,0.7)", borderWidth: 1, borderColor: colors.slate100, marginBottom: 12 },
  fileLabel: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  fileSt: { flexDirection: "row", alignItems: "center", gap: 4 },
  fileText: { fontFamily: fonts.semibold, fontSize: 11 },
  actions: { flexDirection: "row", gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.slate100 },
  act: { flex: 1, height: 36, borderRadius: 8, borderWidth: 1, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  actText: { fontFamily: fonts.semibold, fontSize: 12 },
  guide: { flexDirection: "row", gap: 12, padding: 16, borderRadius: 16, backgroundColor: "rgba(238,242,255,0.7)", borderWidth: 1, borderColor: "#E0E7FF" },
  gTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate900, marginBottom: 4 },
  gItem: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.slate600 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 12, backgroundColor: "#F1F5F9" },
  choiceText: { fontFamily: fonts.semibold, fontSize: 14, color: "#334155" },
  mTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  mNum: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 },
  mBody: { backgroundColor: "rgba(15,23,42,0.05)", borderRadius: 12, minHeight: 220, alignItems: "center", justifyContent: "center", padding: 8 },
  mErr: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate700, marginTop: 8 },
  mErrSub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400, marginTop: 4, textAlign: "center" },
  pdfBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16, backgroundColor: colors.primary, height: 32, paddingHorizontal: 16, borderRadius: 8 },
  pdfBtnText: { fontFamily: fonts.semibold, fontSize: 12, color: "#fff" },
  mBtn: { flex: 1, height: 36, borderRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  mBtnText: { fontFamily: fonts.semibold, fontSize: 12 },
});

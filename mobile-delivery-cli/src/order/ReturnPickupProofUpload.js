import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { AlertTriangle, Camera, CheckCircle, Package, X } from "lucide-react-native";
import { deliveryApi } from "../api/deliveryApi";
import { fileField, pickImages, takePhoto } from "../utils/pickImages";
import { toast } from "../utils/toast";
import { apiMessage } from "../utils/format";
import { fonts } from "../theme";
import { Sheet } from "../components/ui";

const CONDITIONS = [
  { value: "good", label: "Good Condition", bg: "#DCFCE7", fg: "#166534", border: "#86EFAC", icon: "✅" },
  { value: "damaged", label: "Damaged", bg: "#FEF3C7", fg: "#92400E", border: "#FCD34D", icon: "⚠️" },
  { value: "suspicious", label: "Suspicious", bg: "#FEE2E2", fg: "#991B1B", border: "#FCA5A5", icon: "🚨" },
];

// Photos of the product at the customer's door + its condition, sent before the pickup OTP can be requested.
export default function ReturnPickupProofUpload({ orderId, onSubmitted }) {
  const [images, setImages] = useState([]); // [{ url, preview }]
  const [condition, setCondition] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [chooser, setChooser] = useState(false);

  const upload = async (files) => {
    const room = 5 - images.length;
    const list = files.slice(0, room);
    if (!list.length) return;
    setUploading(true);
    const added = [];
    for (const file of list) {
      try {
        const fd = new FormData();
        fd.append("file", fileField(file));
        const res = await deliveryApi.uploadMedia(fd);
        const url = res.data?.result?.url || res.data?.data?.url || res.data?.url;
        if (!url) throw new Error("no url");
        added.push({ url, preview: file.uri });
      } catch {
        // never fall back to an inline copy of the photo: the server needs a real address
        toast.error("Photo upload failed. Please check your internet and try again.");
      }
    }
    setImages((prev) => [...prev, ...added].slice(0, 5));
    setUploading(false);
  };

  const fromCamera = async () => {
    setChooser(false);
    try {
      const photo = await takePhoto();
      if (photo) await upload([photo]);
    } catch (e) {
      toast.error(e?.code === "camera-denied" ? "Camera is blocked. Allow Camera for this app in your phone Settings." : e?.code === "too-big" ? "That photo is too big (10 MB max)." : "Could not open the camera.");
    }
  };
  const fromGallery = async () => {
    setChooser(false);
    try {
      const files = await pickImages({ limit: 5 - images.length });
      if (files.tooBig?.length) toast.error("Some photos are too big (10 MB max) and were skipped.");
      if (files.length) await upload(files);
    } catch {
      toast.error("Could not open your photos.");
    }
  };

  const submit = async () => {
    if (submitting) return;
    if (images.length === 0) return toast.error("Please upload at least 1 photo of the product.");
    if (!condition) return toast.error("Please select the product condition.");
    setSubmitting(true);
    try {
      await deliveryApi.uploadReturnPickupProof(orderId, { images: images.map((i) => i.url), condition, conditionNote: note.trim() || undefined });
      toast.success("Pickup proof uploaded! You can now request OTP.");
      setSubmitted(true);
      onSubmitted?.({ images, condition, conditionNote: note });
    } catch (e) {
      toast.error(apiMessage(e, "Upload failed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <View style={s.done}>
        <CheckCircle size={48} color="#16A34A" />
        <Text style={s.doneTitle}>Proof Uploaded!</Text>
        <Text style={s.doneText}>You can now slide to request the pickup OTP from the customer.</Text>
      </View>
    );
  }

  const off = submitting || uploading || images.length === 0 || !condition;
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.headIcon}><Package size={20} color="#7E22CE" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.headTitle}>Upload Pickup Proof</Text>
          <Text style={s.headSub}>Take photos of product & packaging before pickup</Text>
        </View>
      </View>

      <View>
        <Text style={s.label}>PHOTOS ({images.length}/5) — <Text style={{ color: "#9333EA" }}>Min 1 required</Text></Text>
        <View style={s.grid}>
          {images.map((img, i) => (
            <View key={img.url + i} style={s.thumb}>
              <Image source={{ uri: img.preview || img.url }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              <Pressable onPress={() => setImages((p) => p.filter((_, k) => k !== i))} style={s.x} hitSlop={6} accessibilityLabel="Remove photo">
                <X size={12} color="#fff" />
              </Pressable>
            </View>
          ))}
          {images.length < 5 ? (
            <Pressable onPress={() => setChooser(true)} disabled={uploading} style={s.add} accessibilityRole="button" accessibilityLabel="Add photo">
              {uploading ? (
                <ActivityIndicator size="small" color="#9CA3AF" />
              ) : (
                <>
                  <Camera size={20} color="#9CA3AF" />
                  <Text style={s.addText}>Add</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>

      <View>
        <Text style={s.label}>PRODUCT CONDITION</Text>
        <View style={s.conds}>
          {CONDITIONS.map((c) => {
            const on = condition === c.value;
            return (
              <Pressable key={c.value} onPress={() => setCondition(c.value)} style={[s.cond, { backgroundColor: c.bg, borderColor: on ? "#A855F7" : c.border, borderWidth: on ? 2 : 1, opacity: on ? 1 : 0.7 }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Text style={[s.condText, { color: c.fg }]}>{c.icon} {c.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {condition === "damaged" || condition === "suspicious" ? (
        <View>
          <Text style={s.noteLabel}>{condition === "suspicious" ? "🚨 Describe Suspicious Activity" : "⚠️ Describe Damage"}</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={condition === "suspicious" ? "Describe what looks suspicious..." : "Describe the damage..."}
            placeholderTextColor="#9CA3AF"
            multiline
            maxLength={500}
            style={s.note}
            textAlignVertical="top"
          />
          {condition === "suspicious" ? (
            <View style={s.flag}>
              <AlertTriangle size={16} color="#EF4444" />
              <Text style={s.flagText}>Suspicious pickups are flagged for admin review. Proceed if you believe it is safe.</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable onPress={submit} disabled={off} style={[s.submit, { backgroundColor: off ? "#E5E7EB" : "#9333EA" }]} accessibilityRole="button">
        {submitting ? <ActivityIndicator size="small" color="#9CA3AF" /> : <CheckCircle size={16} color={off ? "#9CA3AF" : "#fff"} />}
        <Text style={[s.submitText, { color: off ? "#9CA3AF" : "#fff" }]}>{submitting ? "Uploading..." : `Submit Proof (${images.length} photo${images.length !== 1 ? "s" : ""})`}</Text>
      </Pressable>
      <Text style={s.foot}>These photos will be reviewed during admin quality check</Text>

      <Sheet visible={chooser} onClose={() => setChooser(false)} title="Add photo">
        <View style={{ gap: 10, paddingBottom: 8 }}>
          <Pressable onPress={fromCamera} style={s.choice} accessibilityRole="button"><Camera size={18} color="#334155" /><Text style={s.choiceText}>Take a photo</Text></Pressable>
          <Pressable onPress={fromGallery} style={s.choice} accessibilityRole="button"><Package size={18} color="#334155" /><Text style={s.choiceText}>Choose from gallery</Text></Pressable>
        </View>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 16, padding: 20, gap: 20, elevation: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  headIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#F3E8FF", alignItems: "center", justifyContent: "center" },
  headTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
  headSub: { fontFamily: fonts.regular, fontSize: 12, color: "#6B7280" },
  label: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.5, color: "#6B7280", marginBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumb: { width: "23%", aspectRatio: 1, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#E5E7EB" },
  x: { position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  add: { width: "23%", aspectRatio: 1, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: "#D1D5DB", backgroundColor: "#F9FAFB", alignItems: "center", justifyContent: "center" },
  addText: { fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF", marginTop: 4 },
  conds: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cond: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  condText: { fontFamily: fonts.semibold, fontSize: 12 },
  noteLabel: { fontFamily: fonts.medium, fontSize: 12, color: "#6B7280", marginBottom: 4 },
  note: { borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, fontFamily: fonts.regular, fontSize: 14, color: "#111827", minHeight: 60 },
  flag: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 8, backgroundColor: "#FEF2F2", borderWidth: 1, borderColor: "#FECACA", borderRadius: 8, padding: 8 },
  flagText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: "#B91C1C" },
  submit: { height: 48, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.bold, fontSize: 14 },
  foot: { fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF", textAlign: "center" },
  done: { backgroundColor: "#F0FDF4", borderWidth: 1, borderColor: "#BBF7D0", borderRadius: 16, padding: 20, alignItems: "center", gap: 12 },
  doneTitle: { fontFamily: fonts.bold, fontSize: 18, color: "#166534" },
  doneText: { fontFamily: fonts.regular, fontSize: 14, color: "#15803D", textAlign: "center" },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 12, backgroundColor: "#F1F5F9" },
  choiceText: { fontFamily: fonts.semibold, fontSize: 14, color: "#334155" },
});

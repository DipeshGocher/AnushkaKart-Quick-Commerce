import { useEffect, useState } from "react";
import { View, Text, Pressable, Modal, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { Camera, X, Check } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { FALLBACK_RETURN_REASONS } from "../constants/returnReasons";
import { DISPUTE_REASON_MIN_LENGTH } from "../utils/returnQc";
import { pickImages } from "../utils/pickImages";
import ProofImagePicker, { uploadProofImage } from "./ProofImagePicker";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";

// Request Return and Raise a dispute boxes of OrderDetailPage.
function Box({ children, onBackdrop }) {
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onBackdrop} />
      <View style={styles.card}>{children}</View>
    </KeyboardAvoidingView>
  );
}

export function ReturnRequestModal({ visible, order, onClose, onSubmit, submitting }) {
  const [selected, setSelected] = useState({});
  const [reasons, setReasons] = useState(FALLBACK_RETURN_REASONS);
  const [reasonCode, setReasonCode] = useState("");
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [assure, setAssure] = useState(false);
  const [images, setImages] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    customerApi
      .getReturnReasons()
      .then((res) => {
        const list = res?.data?.results || res?.data?.result;
        if (alive && Array.isArray(list) && list.length) setReasons(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [visible]);

  if (!visible || !order) return null;

  const toggle = (index) => {
    const item = order.items?.[index];
    if (item && (item.isReturnable === false || item.product?.isReturnable === false)) {
      toast.error(`"${item.name}" is a non-returnable item.`);
      return;
    }
    setSelected((prev) => {
      const next = { ...prev };
      if (next[index]) delete next[index];
      else next[index] = { quantity: order.items[index].quantity };
      return next;
    });
  };

  const addPhotos = async () => {
    if (uploading) return;
    const slots = 5 - images.length;
    if (slots <= 0) return;
    let picked = [];
    try {
      picked = await pickImages({ limit: slots });
    } catch {
      toast.error("Could not open your photos.");
      return;
    }
    if (!picked.length) return;
    setUploading(true);
    const urls = [];
    for (const file of picked) {
      try {
        const url = await uploadProofImage(file);
        if (url) urls.push(url);
        else toast.error("Failed to process image.");
      } catch {
        toast.error("Failed to process image.");
      }
    }
    setImages((prev) => [...prev, ...urls].slice(0, 5));
    setUploading(false);
  };

  const submit = () => {
    if (!Object.keys(selected).length) return toast.error("Please select at least one item to return.");
    if (!reasonCode || !reason.trim()) return toast.error("Please provide a reason for return.");
    if (!assure) return toast.error("Please confirm that the product is in good condition with accessories.");
    if (images.length === 0) return toast.error("Please upload at least 1 image of the product.");
    onSubmit({
      items: Object.entries(selected).map(([idx, val]) => ({ itemIndex: Number(idx), quantity: val.quantity })),
      reasonCode,
      reason,
      reasonDetail: detail,
      conditionAssurance: assure,
      images,
    });
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => !submitting && onClose()}>
      <Box onBackdrop={() => !submitting && onClose()}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16 }}>
          <Text style={styles.title}>Request Return</Text>
          <Text style={styles.hint}>Select every item you want to return and tell us why. Only one return request can be made for an order, so include all of them now.</Text>

          <View style={{ gap: 12 }}>
            {order.items.map((item, idx) => {
              const nonReturnable = item.isReturnable === false || item.product?.isReturnable === false;
              const checked = !!selected[idx];
              return (
                <Pressable key={idx} onPress={() => !nonReturnable && toggle(idx)} style={[styles.itemRow, nonReturnable ? { borderColor: "#FFE4E6", backgroundColor: "rgba(255,241,242,0.6)", opacity: 0.8 } : { borderColor: colors.slate100 }]}>
                  <View style={[styles.check, checked && { backgroundColor: colors.slate900, borderColor: colors.slate900 }, nonReturnable && { opacity: 0.4 }]}>{checked && <Check size={12} color="#fff" strokeWidth={3} />}</View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 }} numberOfLines={1}>
                        {item.name}
                        {item.variantName ? ` (${item.variantName})` : ""}
                      </Text>
                      {nonReturnable && (
                        <View style={{ backgroundColor: "#FFE4E6", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
                          <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: "#BE123C", letterSpacing: 0.6 }}>NON-RETURNABLE</Text>
                        </View>
                      )}
                    </View>
                    <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 }}>
                      Qty: {item.quantity} • ₹{item.price * item.quantity}
                    </Text>
                    {nonReturnable && <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: "#E11D48", marginTop: 2 }}>{item.returnPolicyNote || item.product?.returnPolicyNote || "Perishable or hygiene item"}</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.label}>Reason for return</Text>
            <Pressable onPress={() => setPickOpen(true)} style={styles.select}>
              <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: reason ? colors.slate900 : colors.slate400 }}>{reason || "Select a reason..."}</Text>
            </Pressable>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.label}>Detailed Issue Mention</Text>
            <TextInput value={detail} onChangeText={setDetail} multiline numberOfLines={2} textAlignVertical="top" placeholder="Describe the issue with the product..." placeholderTextColor={colors.slate400} style={[styles.input, { minHeight: 64 }]} />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={[styles.label, { textTransform: "uppercase" }]}>Photos ({images.length}/5) *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
              {images.map((img, index) => (
                <View key={img + index} style={styles.thumb}>
                  <Image source={{ uri: img }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                  <Pressable onPress={() => setImages((prev) => prev.filter((_, i) => i !== index))} style={styles.thumbX} accessibilityLabel="Remove photo">
                    <X size={12} color="#fff" />
                  </Pressable>
                </View>
              ))}
              {images.length < 5 && (
                <Pressable onPress={addPhotos} disabled={uploading} style={styles.addThumb} accessibilityLabel="Add photo">
                  {uploading ? <ActivityIndicator size="small" color={colors.slate400} /> : <Camera size={20} color={colors.slate400} />}
                </Pressable>
              )}
            </ScrollView>
          </View>

          <Pressable onPress={() => setAssure((v) => !v)} style={styles.assure}>
            <View style={[styles.check, { borderColor: "#FCD34D" }, assure && { backgroundColor: "#D97706", borderColor: "#D97706" }]}>{assure && <Check size={12} color="#fff" strokeWidth={3} />}</View>
            <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: "#78350F", lineHeight: 16 }}>I confirm the product is returned with proper accessories and is in good condition.</Text>
          </Pressable>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
            <Pressable onPress={() => !submitting && onClose()} disabled={submitting} style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate600 }}>Cancel</Text>
            </Pressable>
            <Pressable onPress={submit} disabled={submitting || uploading} style={[styles.primary, (submitting || uploading) && { opacity: 0.7 }]}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#fff" }}>{submitting ? "Submitting..." : "Submit Request"}</Text>
            </Pressable>
          </View>
        </ScrollView>

        <Modal visible={pickOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPickOpen(false)}>
          <View style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setPickOpen(false)} />
            <View style={[styles.card, { maxHeight: "70%" }]}>
              <ScrollView>
                {reasons.map((r) => (
                  <Pressable
                    key={r.code}
                    onPress={() => {
                      setReasonCode(r.code);
                      setReason(r.label);
                      setPickOpen(false);
                    }}
                    style={{ paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.slate100, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
                  >
                    <Text style={{ fontFamily: reasonCode === r.code ? fonts.bold : fonts.regular, fontSize: 14, color: colors.slate900 }}>{r.label}</Text>
                    {reasonCode === r.code && <Check size={16} color={colors.slate900} />}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </Box>
    </Modal>
  );
}

export function DisputeModal({ visible, onClose, onSubmit, submitting }) {
  const [reason, setReason] = useState("");
  const [images, setImages] = useState([]);
  if (!visible) return null;
  const ok = reason.trim().length >= DISPUTE_REASON_MIN_LENGTH;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => !submitting && onClose()}>
      <Box onBackdrop={() => !submitting && onClose()}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16 }}>
          <Text style={styles.title}>Raise a dispute</Text>
          <Text style={styles.hint}>Tell us why the quality check result is wrong. Our team will review your message and photos. You can raise a dispute only once.</Text>
          <TextInput value={reason} onChangeText={setReason} multiline numberOfLines={4} textAlignVertical="top" placeholder="e.g. The item was in perfect condition when I handed it over..." placeholderTextColor={colors.slate400} style={[styles.input, { minHeight: 100, borderRadius: 16, padding: 12 }]} editable={!submitting} />
          <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 }}>
            {reason.trim().length}/{DISPUTE_REASON_MIN_LENGTH} characters minimum
          </Text>
          <ProofImagePicker images={images} onChange={setImages} onError={(m) => toast.error(m)} label="Photos (optional)" />
          <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
            <Pressable onPress={onClose} disabled={submitting} style={[styles.half, { borderWidth: 1, borderColor: colors.slate200 }]}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate700 }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onSubmit({ reason: reason.trim(), images }, () => { setReason(""); setImages([]); })}
              disabled={submitting || !ok}
              style={[styles.half, { backgroundColor: colors.slate900 }, (submitting || !ok) && { opacity: 0.5 }]}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#fff" }}>{submitting ? "Submitting..." : "Submit dispute"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </Box>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  card: { backgroundColor: "#fff", borderRadius: 24, width: "100%", maxWidth: 448, maxHeight: "92%", padding: 24 },
  title: { fontFamily: fonts.black, fontSize: 18, color: colors.slate900 },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  select: { borderWidth: 1, borderColor: colors.slate200, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10 },
  input: { borderWidth: 1, borderColor: colors.slate200, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, fontFamily: fonts.regular, color: colors.slate900 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, borderWidth: 1 },
  check: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.slate300, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  thumb: { width: 64, height: 64, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200 },
  thumbX: { position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  addThumb: { width: 64, height: 64, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate300, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center" },
  assure: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 12, borderRadius: 16, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A" },
  primary: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.slate900 },
  half: { flex: 1, paddingVertical: 12, borderRadius: 16, alignItems: "center" },
});

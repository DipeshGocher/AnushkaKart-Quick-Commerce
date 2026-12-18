import { useState } from "react";
import { View, Text, Pressable, ScrollView, Modal, ActivityIndicator, StyleSheet, KeyboardAvoidingView, Platform } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { Star, X, Upload, Camera, CheckCircle2 } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { pickImages, fileField } from "../utils/pickImages";
import { applyCloudinaryTransform } from "../utils/imageUtils";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";

// Port of customer/components/shared/ReviewSubmissionModal.jsx (stars, review text, up to 5 photos).
const RATING_LABELS = { 1: "Poor", 2: "Fair", 3: "Good", 4: "Very Good", 5: "Excellent" };

const idString = (v) => (v && typeof v !== "object" && String(v) !== "[object Object]" ? String(v) : "");
function extractProductId(p) {
  if (!p) return "";
  if (typeof p === "string") return idString(p);
  if (p.product && typeof p.product === "object" && p.product._id) return String(p.product._id);
  return idString(p.product) || (p.productId && typeof p.productId === "object" && p.productId._id ? String(p.productId._id) : idString(p.productId)) || idString(p._id) || idString(p.id);
}

export default function ReviewSubmissionModal({ isOpen, onClose, product, onReviewSubmitted, initialRating }) {
  const [rating, setRating] = useState(Math.min(5, Math.max(1, Number(initialRating) || 5)));
  const [comment, setComment] = useState("");
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !product) return null;
  const productId = extractProductId(product);
  const productName = product.name || product.title || product.product?.title || product.product?.name || "Product";
  const productImage = product.image || product.images?.[0] || product.mainImage || product.product?.image || product.product?.images?.[0];

  const addPhotos = async () => {
    const slots = 5 - files.length;
    if (slots <= 0) {
      toast.info("You can upload a maximum of 5 images");
      return;
    }
    try {
      const picked = await pickImages({ limit: slots });
      if (picked.tooBig?.length) toast.info(`"${picked.tooBig[0]}" exceeds 10MB limit`);
      if (picked.length) setFiles((prev) => [...prev, ...picked].slice(0, 5));
    } catch {
      toast.error("Could not open your photos.");
    }
  };

  const submit = async () => {
    if (submitting) return;
    if (!comment.trim()) {
      toast.info("Please share your experience / write a review");
      return;
    }
    if (!productId) {
      toast.error("Unable to identify product reference");
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("productId", String(productId));
      formData.append("rating", String(rating));
      formData.append("comment", comment.trim());
      files.forEach((f) => formData.append("images", fileField(f)));
      const res = await customerApi.submitReview(formData);
      if (res.data?.success) {
        toast.success("Review submitted! It will appear once verified by admin.");
        onReviewSubmitted?.(productId, { rating, comment: comment.trim() });
        onClose();
      } else {
        toast.error(res.data?.message || "Failed to submit review");
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to submit review");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => !submitting && onClose()}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => !submitting && onClose()} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <View>
              <Text style={styles.title}>Rate & Review Product</Text>
              <Text style={styles.sub}>Delivered Order Verification</Text>
            </View>
            <Pressable onPress={onClose} disabled={submitting} style={styles.close} accessibilityLabel="Close">
              <X size={18} color={colors.slate600} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }} keyboardShouldPersistTaps="handled">
            <View style={styles.productStrip}>
              <View style={styles.productImg}>
                <Image source={{ uri: applyCloudinaryTransform(productImage) }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.productName} numberOfLines={1}>{productName}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                  <CheckCircle2 size={13} color="#059669" />
                  <Text style={styles.verified}>Delivered & Verified Purchase</Text>
                </View>
              </View>
            </View>

            <View style={{ alignItems: "center", gap: 8, paddingVertical: 8 }}>
              <Text style={styles.label}>OVERALL RATING</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} onPress={() => setRating(n)} hitSlop={4} accessibilityLabel={`Rate ${n} star`}>
                    <Star size={32} color={n <= rating ? "#10B981" : colors.slate200} fill={n <= rating ? "#10B981" : "transparent"} />
                  </Pressable>
                ))}
              </View>
              <View style={styles.pill}>
                <Text style={styles.pillText}>{RATING_LABELS[rating] || "Select rating"}</Text>
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={styles.fieldLabel}>Your Review <Text style={{ color: "#F43F5E" }}>*</Text></Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="Share your experience... How is the quality, packaging, and performance?"
                placeholderTextColor={colors.slate400}
                style={styles.textarea}
                editable={!submitting}
              />
            </View>

            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Camera size={15} color={colors.slate500} />
                  <Text style={styles.fieldLabel}>Add Photos (Optional)</Text>
                </View>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: colors.slate400 }}>{files.length}/5 photos</Text>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {files.map((f, idx) => (
                  <View key={f.uri} style={styles.thumb}>
                    <Image source={{ uri: f.uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                    <Pressable onPress={() => setFiles((prev) => prev.filter((_, i) => i !== idx))} style={styles.thumbX} accessibilityLabel="Remove photo">
                      <X size={12} color="#fff" />
                    </Pressable>
                  </View>
                ))}
                {files.length < 5 && (
                  <Pressable onPress={addPhotos} style={styles.addThumb}>
                    <Upload size={18} color={colors.slate400} />
                    <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 }}>Upload</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable onPress={onClose} disabled={submitting} style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 }}>Cancel</Text>
            </Pressable>
            <Pressable onPress={submit} disabled={submitting} style={[styles.submit, submitting && { opacity: 0.5 }]}>
              {submitting && <ActivityIndicator size="small" color="#fff" />}
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#fff" }}>{submitting ? "Submitting..." : "Submit for Review"}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: 16 },
  sheet: { width: "100%", maxWidth: 512, maxHeight: "90%", backgroundColor: "#fff", borderRadius: 24, overflow: "hidden" },
  head: { paddingHorizontal: 24, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: colors.slate100, backgroundColor: "rgba(248,250,252,0.5)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: fonts.black, fontSize: 16, color: colors.slate900 },
  sub: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate500, marginTop: 2 },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  productStrip: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 16, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100 },
  productImg: { width: 56, height: 56, borderRadius: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200, overflow: "hidden" },
  productName: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  verified: { fontFamily: fonts.bold, fontSize: 11, color: "#059669" },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate400, letterSpacing: 1.5 },
  pill: { backgroundColor: "#ECFDF5", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontFamily: fonts.bold, fontSize: 12, color: "#047857" },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  textarea: { minHeight: 100, padding: 14, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate200, borderRadius: 16, fontSize: 14, fontFamily: fonts.medium, color: colors.slate900 },
  thumb: { width: 80, height: 80, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200 },
  thumbX: { position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center" },
  addThumb: { width: 80, height: 80, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center", gap: 4 },
  footer: { paddingHorizontal: 24, paddingVertical: 16, borderTopWidth: 1, borderTopColor: colors.slate100, backgroundColor: "rgba(248,250,252,0.5)", flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12 },
  submit: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: colors.primary, borderRadius: 12 },
});

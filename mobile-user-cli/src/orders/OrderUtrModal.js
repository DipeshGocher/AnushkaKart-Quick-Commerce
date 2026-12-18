import { useRef, useState } from "react";
import { View, Text, Pressable, Modal, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import TextInput from "../components/TextInput";
import * as Clipboard from "../native/clipboard";
import QRCode from "react-native-qrcode-svg";
import { QrCode, X, Download, Copy, Check, CheckCircle } from "lucide-react-native";
import { shareQrPng } from "../payment/qrShare";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";

// The UPI QR + UTR box of OrderDetailPage (Pay via UPI QR / Submit UTR / Re-enter UTR).
export default function OrderUtrModal({ visible, order, upiId, upiDisplayName, initialUtr, onClose, onSubmit, submitting }) {
  const [utr, setUtr] = useState(initialUtr || "");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const qrRef = useRef(null);
  if (!order) return null;
  const total = order.pricing?.total;

  const copy = async () => {
    if (!upiId) return;
    try {
      await Clipboard.setStringAsync(upiId);
      setCopied(true);
      toast.success("UPI ID copied to clipboard");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Could not copy the UPI ID.");
    }
  };

  const saveQr = () => {
    if (!qrRef.current || saving) return;
    setSaving(true);
    try {
      qrRef.current.toDataURL(async (b64) => {
        try {
          await shareQrPng(b64, `payment-qr-${total ?? ""}.png`);
        } catch {
          toast.error("Could not save the QR. Please take a screenshot instead.");
        } finally {
          setSaving(false);
        }
      });
    } catch {
      setSaving(false);
    }
  };

  const url = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiDisplayName || "")}&am=${total}&cu=INR&tn=${encodeURIComponent(`Order_${order.orderId}`)}`;

  return (
    <Modal visible={Boolean(visible)} transparent animationType="fade" statusBarTranslucent onRequestClose={() => !submitting && onClose()}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16 }}>
            <View style={styles.head}>
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <QrCode size={20} color="#059669" />
                  <Text style={styles.title}>Pay With QR</Text>
                </View>
                <Text style={styles.orderId}>Order #{order.orderId}</Text>
              </View>
              <Pressable onPress={onClose} disabled={submitting} hitSlop={8} accessibilityLabel="Close">
                <X size={20} color={colors.slate400} />
              </Pressable>
            </View>

            <View style={styles.locked}>
              <Text style={styles.lockedLabel}>EXACT AMOUNT</Text>
              <Text style={styles.lockedValue}>₹{total}</Text>
            </View>

            <View style={styles.qrCard}>
              <View>
                <View style={styles.qrBox}>
                  {upiId ? <QRCode value={url} size={170} getRef={(c) => (qrRef.current = c)} /> : <Text style={{ width: 170, fontFamily: fonts.bold, fontSize: 12, color: "#E11D48" }}>UPI payment is not set up yet. Please contact support.</Text>}
                </View>
                <Pressable onPress={saveQr} disabled={saving || !upiId} style={styles.save} accessibilityLabel="Save QR">
                  {saving ? <ActivityIndicator size="small" color={colors.slate700} /> : <Download size={17} color={colors.slate700} />}
                </Pressable>
              </View>
              <View style={styles.upiRow}>
                <Text style={styles.upiText} numberOfLines={1}>{upiId}</Text>
                <Pressable onPress={copy} style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 8 }} hitSlop={6}>
                  {copied ? <Check size={14} color="#059669" /> : <Copy size={14} color="#2563EB" />}
                  <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#2563EB" }}>{copied ? "Copied" : "Copy"}</Text>
                </Pressable>
              </View>
            </View>

            <View style={{ gap: 12 }}>
              <Text style={styles.utrLabel}>12-DIGIT UTR / REFERENCE NO. <Text style={{ color: "#F43F5E" }}>*</Text></Text>
              <TextInput
                value={utr}
                onChangeText={(t) => setUtr(t.replace(/\D/g, "").slice(0, 12))}
                placeholder="e.g. 402938491029"
                placeholderTextColor={colors.slate400}
                keyboardType="number-pad"
                maxLength={12}
                editable={!submitting}
                style={[styles.input, utr ? { letterSpacing: 3, fontFamily: fonts.bold } : null]}
              />
              <Pressable onPress={() => onSubmit(utr)} disabled={submitting || utr.length !== 12} style={({ pressed }) => [styles.submit, (submitting || utr.length !== 12) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.98 }] }]}>
                {submitting ? (
                  <>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.submitText}>Submitting...</Text>
                  </>
                ) : (
                  <>
                    <CheckCircle size={18} color="#fff" />
                    <Text style={styles.submitText}>Submit Payment Proof</Text>
                  </>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center", padding: 16 },
  card: { backgroundColor: "#fff", borderRadius: 24, width: "100%", maxWidth: 448, maxHeight: "92%", padding: 20 },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.slate100, paddingBottom: 12 },
  title: { fontFamily: fonts.black, fontSize: 16, color: colors.slate900 },
  orderId: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate400, marginTop: 2 },
  locked: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", borderRadius: 16, padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  lockedLabel: { fontFamily: fonts.bold, fontSize: 12, color: "#064E3B", letterSpacing: 0.8 },
  lockedValue: { fontFamily: fonts.black, fontSize: 20, color: "#047857" },
  qrCard: { backgroundColor: colors.slate50, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.slate200, alignItems: "center", gap: 12 },
  qrBox: { backgroundColor: "#fff", padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.slate200 },
  save: { position: "absolute", top: -8, right: -8, height: 36, width: 36, borderRadius: 18, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200, alignItems: "center", justifyContent: "center", elevation: 3 },
  upiRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.slate200, alignSelf: "stretch" },
  upiText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate600, flex: 1 },
  utrLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate800, letterSpacing: 0.6 },
  input: { borderWidth: 1, borderColor: colors.slate300, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: colors.slate900, textAlign: "center", fontFamily: fonts.regular },
  submit: { backgroundColor: "#059669", paddingVertical: 14, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.extrabold, fontSize: 15, color: "#fff" },
});

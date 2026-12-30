import { useState } from "react";
import { View, Text, Pressable, Modal, ScrollView, ActivityIndicator, StyleSheet } from "react-native";
import { X, Printer } from "lucide-react-native";
import { useSettings } from "../settings/SettingsContext";
import { shareInvoicePdf } from "./invoicePdf";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";

// Port of customer/components/order/InvoiceModal.jsx. "Print" makes the PDF and opens the share/print sheet.
const Line = ({ label, value, green }) => (
  <View style={styles.line}>
    <Text style={[styles.lineText, green && { color: "#16A34A", fontFamily: fonts.medium }]}>{label}</Text>
    <Text style={[styles.lineText, green && { color: "#16A34A", fontFamily: fonts.medium }]}>{value}</Text>
  </View>
);

export default function InvoiceModal({ isOpen, onClose, order }) {
  const { settings } = useSettings();
  const [busy, setBusy] = useState(false);
  if (!order) return null;
  const appName = settings?.appName || "App";
  const primary = settings?.primaryColor || colors.primary;
  const p = order.pricing || {};

  const doPrint = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await shareInvoicePdf({ order, settings });
    } catch (e) {
      toast.error(e?.message || "Could not create the invoice.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={Boolean(isOpen)} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.head}>
            <View>
              <Text style={{ fontFamily: fonts.black, fontSize: 18, color: colors.slate800 }}>Invoice</Text>
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 }}>#{order.orderId || order.id}</Text>
            </View>
            <Pressable onPress={onClose} style={styles.close} accessibilityLabel="Close">
              <X size={20} color={colors.slate500} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.black, fontSize: 22, color: primary }}>{appName}</Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 4 }}>
                  {settings?.companyName || "Quick Commerce"}
                  {"\n"}
                  {settings?.address || "—"}
                </Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.slate800, marginTop: 14 }}>
                  Order ID: <Text style={{ fontFamily: fonts.medium, color: colors.slate600 }}>#{order.orderId || order.id}</Text>
                </Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.slate800 }}>
                  Date: <Text style={{ fontFamily: fonts.medium, color: colors.slate600 }}>{order.createdAt ? new Date(order.createdAt).toLocaleDateString() : "—"}</Text>
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.slate800 }}>Bill To:</Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 4, textAlign: "right" }}>
                  {order.address?.name}
                  {"\n"}
                  {order.address?.phone}
                </Text>
              </View>
            </View>

            <View style={styles.table}>
              <View style={[styles.tr, { backgroundColor: colors.slate50 }]}>
                <Text style={[styles.th, { flex: 1 }]}>Item</Text>
                <Text style={[styles.th, { width: 40, textAlign: "right" }]}>Qty</Text>
                <Text style={[styles.th, { width: 70, textAlign: "right" }]}>Price</Text>
              </View>
              {(order.items || []).map((item, idx) => (
                <View key={idx} style={[styles.tr, { borderTopWidth: 1, borderTopColor: "#F8FAFC" }]}>
                  <Text style={[styles.td, { flex: 1, fontFamily: fonts.medium, color: colors.slate700 }]}>{item.name || item.product?.name}</Text>
                  <Text style={[styles.td, { width: 40, textAlign: "right", color: colors.slate500 }]}>{item.quantity || item.qty}</Text>
                  <Text style={[styles.td, { width: 70, textAlign: "right", fontFamily: fonts.bold, color: colors.slate800 }]}>₹{item.price}</Text>
                </View>
              ))}
            </View>

            <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.slate100, paddingTop: 8 }}>
              <Line label="Subtotal" value={`₹${p.subtotal || 0}`} />
              <Line label="Delivery Fee" value={`₹${p.deliveryFee || 0}`} />
              {(p.codFee || 0) > 0 && <Line label="COD Fee" value={`₹${p.codFee}`} />}
              {(p.packagingFee || 0) > 0 && <Line label="Packaging Fee" value={`₹${p.packagingFee}`} />}
              {(p.discount || 0) > 0 && <Line green label="Discount" value={`- ₹${p.discount}`} />}
              <Line label="Tax (GST)" value={`₹${p.gst || 0}`} />
              <View style={[styles.line, { borderTopWidth: 1, borderTopColor: colors.slate100, paddingTop: 8 }]}>
                <Text style={{ fontFamily: fonts.black, fontSize: 16, color: colors.slate800 }}>Grand Total</Text>
                <Text style={{ fontFamily: fonts.black, fontSize: 16, color: colors.slate800 }}>₹{p.total || 0}</Text>
              </View>
              {order.codAdvance?.status === "PAID" && (
                <>
                  <Line label="Advance paid online" value={`₹${order.codAdvance.amount}`} />
                  <Line label="To pay on delivery" value={`₹${Math.max(0, (p.total || 0) - (order.codAdvance.amount || 0))}`} />
                </>
              )}
            </View>
          </ScrollView>

          <View style={styles.foot}>
            <Pressable onPress={doPrint} disabled={busy} style={[styles.printBtn, { backgroundColor: primary }, busy && { opacity: 0.6 }]}>
              {busy ? <ActivityIndicator size="small" color="#fff" /> : <Printer size={18} color="#fff" />}
              <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: "#fff" }}>Print</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: 16 },
  card: { backgroundColor: "#fff", borderRadius: 24, width: "100%", maxWidth: 512, maxHeight: "92%", overflow: "hidden" },
  head: { backgroundColor: colors.slate50, paddingHorizontal: 24, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.slate100, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  close: { padding: 8, backgroundColor: "#fff", borderRadius: 999, borderWidth: 1, borderColor: colors.slate100 },
  table: { borderWidth: 1, borderColor: colors.slate100, borderRadius: 12, overflow: "hidden" },
  tr: { flexDirection: "row", paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  th: { fontFamily: fonts.bold, fontSize: 13, color: colors.slate500 },
  td: { fontFamily: fonts.regular, fontSize: 13 },
  line: { flexDirection: "row", justifyContent: "space-between" },
  lineText: { fontFamily: fonts.regular, fontSize: 13, color: colors.slate500 },
  foot: { paddingHorizontal: 24, paddingVertical: 16, backgroundColor: colors.slate50, borderTopWidth: 1, borderTopColor: colors.slate100 },
  printBtn: { paddingVertical: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});

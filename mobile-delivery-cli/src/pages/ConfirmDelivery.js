import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useLocalSearchParams, useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle, IndianRupee, ShieldCheck } from "lucide-react-native";
import Page from "../components/Page";
import { Button, Card } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import DeliverySlideButton from "../order/DeliverySlideButton";
import OtpInput from "../order/OtpInput";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";

// Payment + OTP screen for handing over an order (web: DeliveryConfirmation.jsx).
export default function ConfirmDelivery() {
  const { orderId: raw } = useLocalSearchParams();
  const orderId = Array.isArray(raw) ? raw[0] : raw;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cash, setCash] = useState("");
  const [otpGenerated, setOtpGenerated] = useState(false);
  const [completed, setCompleted] = useState(false);
  const timer = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const res = await deliveryApi.getOrderDetails(orderId);
        if (alive && res.data.success) setOrder(res.data.result);
      } catch {
        if (alive) toast.error("Failed to load order details");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [orderId]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // a COD advance is already paid online: only the rest is taken at the door
  const amount = Math.max(0, (order?.pricing?.total || 0) - (order?.codAdvance?.amount || 0));
  const method = String(order?.payment?.method || "").toLowerCase();
  const prepaid = method !== "cash" && method !== "cod";

  if (completed) {
    return (
      <View style={[s.doneWrap, { paddingTop: 24 + insets.top }]}>
        <View style={s.doneCircle}><CheckCircle size={96} color={colors.brand500} strokeWidth={1.5} /></View>
        <Text style={s.doneTitle}>Delivery Successful!</Text>
        <Text style={s.doneSub}>Order #{orderId} has been delivered.</Text>
        <Button title="Back to Dashboard" onPress={() => router.replace("/")} style={{ paddingHorizontal: 32 }} />
      </View>
    );
  }

  return (
    <Page bg="#F9FAFB" noNavPadding contentStyle={{ padding: 24, paddingTop: 24 + insets.top }}>
      <View style={s.head}>
        <Text style={s.title}>Confirm Delivery</Text>
        <Text style={s.orderRef}>Order: #{orderId}</Text>
      </View>

      <View style={{ gap: 24 }}>
        <Card style={[s.pay, { borderLeftColor: prepaid ? colors.brand500 : colors.primary, backgroundColor: prepaid ? "rgba(245,245,255,0.3)" : "rgba(238,238,255,0.3)" }]}>
          <View style={s.payTop}>
            <View>
              <Text style={s.payLabel}>{prepaid ? "PAYMENT STATUS" : "AMOUNT TO COLLECT"}</Text>
              <Text style={[s.payValue, { color: prepaid ? colors.brand600 : colors.primary }]}>{prepaid ? "PAID" : `₹${amount}`}</Text>
            </View>
            <View style={[s.payIcon, { backgroundColor: prepaid ? colors.brand100 : colors.brand100 }]}>
              {prepaid ? <CheckCircle size={32} color={colors.brand600} /> : <IndianRupee size={32} color={colors.primary} />}
            </View>
          </View>
          {!prepaid ? (
            <View style={s.cashBox}>
              <Text style={s.cashLabel}>Cash Received</Text>
              <View style={s.cashRow}>
                <Text style={s.rupee}>₹</Text>
                <TextInput value={cash} onChangeText={setCash} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#9CA3AF" style={s.cashInput} />
              </View>
              {Number(cash) > amount ? (
                <View style={s.change}>
                  <CheckCircle size={16} color={colors.brand700} />
                  <Text style={s.changeText}>Return Change: <Text style={{ fontFamily: fonts.bold }}>₹{Number(cash) - amount}</Text></Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </Card>

        {!otpGenerated ? (
          <Card style={s.card}>
            <View style={s.cardHead}>
              <ShieldCheck size={24} color={colors.primary} />
              <Text style={s.cardTitle}>Generate Delivery OTP</Text>
            </View>
            <Text style={s.cardText}>Slide the button below to generate an OTP for the customer. You must be within 0-120 meters of the delivery location.</Text>
            <DeliverySlideButton orderId={orderId} onSuccess={() => setOtpGenerated(true)} />
          </Card>
        ) : (
          <Card style={s.card}>
            <OtpInput
              orderId={orderId}
              onSuccess={() => {
                setCompleted(true);
                timer.current = setTimeout(() => router.replace("/"), 2500);
              }}
            />
          </Card>
        )}
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: "#111827" },
  orderRef: { fontFamily: fonts.bold, fontSize: 12, color: "#9CA3AF" },
  pay: { padding: 24, borderLeftWidth: 4 },
  payTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 },
  payLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8, color: "#6B7280", marginBottom: 4 },
  payValue: { fontFamily: fonts.extrabold, fontSize: 36 },
  payIcon: { padding: 12, borderRadius: 999 },
  cashBox: { backgroundColor: "#fff", padding: 16, borderRadius: 12, borderWidth: 1, borderColor: "rgba(102,102,255,0.2)", marginTop: 16 },
  cashLabel: { fontFamily: fonts.medium, fontSize: 14, color: "#374151", marginBottom: 8 },
  cashRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 8, paddingHorizontal: 12 },
  rupee: { fontFamily: fonts.bold, fontSize: 14, color: "#6B7280", marginRight: 6 },
  cashInput: { flex: 1, fontFamily: fonts.bold, fontSize: 18, color: "#111827", paddingVertical: 10 },
  change: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, padding: 8, backgroundColor: colors.brand50, borderWidth: 1, borderColor: colors.brand100, borderRadius: 8 },
  changeText: { fontFamily: fonts.medium, fontSize: 14, color: colors.brand700 },
  card: { padding: 24 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 18, color: "#1F2937" },
  cardText: { fontFamily: fonts.regular, fontSize: 14, color: "#6B7280", marginBottom: 16 },
  doneWrap: { flex: 1, backgroundColor: colors.brand50, alignItems: "center", justifyContent: "center", padding: 24 },
  doneCircle: { backgroundColor: "#fff", borderRadius: 999, padding: 24, marginBottom: 24, elevation: 6 },
  doneTitle: { fontFamily: fonts.bold, fontSize: 30, color: "#111827", marginBottom: 8, textAlign: "center" },
  doneSub: { fontFamily: fonts.regular, fontSize: 16, color: "#6B7280", marginBottom: 32 },
});

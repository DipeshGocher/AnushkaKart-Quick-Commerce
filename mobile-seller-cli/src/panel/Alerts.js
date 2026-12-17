import { Modal, StyleSheet, Text, View, Pressable } from "react-native";
import { BellRing, Check, Clock, Truck, X } from "lucide-react-native";
import { colors, fonts } from "../theme";
import { formatTimeLeft, usePanel } from "./PanelContext";

// Global "New Order Received!" and "Rider at Store!" dialogs (web: DashboardLayout.jsx).
// Android back never closes the new-order alert: it must be accepted, declined or time out.
export default function Alerts() {
  const { newOrderAlert, timeLeft, windowTotal, acceptOrder, declineOrder, returnOtpAlert, dismissReturnOtp } = usePanel();
  const low = timeLeft < 30;
  const pct = windowTotal > 0 ? Math.max(0, Math.min(100, (timeLeft / windowTotal) * 100)) : 0;
  return (
    <>
      <Modal visible={!!newOrderAlert} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
        <View style={s.back}>
          {newOrderAlert ? (
            <View style={s.box}>
              <View style={[s.circle, { backgroundColor: colors.brand100 }]}>
                <BellRing size={40} color={colors.primary} />
              </View>
              <Text style={s.title}>New Order Received!</Text>
              <Text style={s.text}>
                You have a new order <Text style={{ color: colors.primary, fontFamily: fonts.bold }}>#{newOrderAlert.orderId}</Text> for{" "}
                <Text style={{ color: colors.slate900, fontFamily: fonts.bold }}>₹{newOrderAlert.pricing?.total || newOrderAlert.total}</Text>
              </Text>
              <View style={s.bar}>
                <View style={[s.barFill, { width: `${pct}%`, backgroundColor: low ? colors.rose500 : colors.primary }]} />
              </View>
              <View style={s.timeRow}>
                <Clock size={20} color={low ? colors.rose500 : colors.slate600} />
                <Text style={[s.time, low && { color: colors.rose600 }]}>
                  Accept within <Text style={{ fontFamily: fonts.black, color: low ? colors.rose600 : colors.slate900 }}>{formatTimeLeft(timeLeft)}</Text>
                </Text>
              </View>
              <View style={s.btns}>
                <Pressable style={[s.btn, { backgroundColor: colors.slate100 }]} onPress={() => declineOrder(newOrderAlert.orderId)}>
                  <X size={20} color={colors.slate600} />
                  <Text style={[s.btnText, { color: colors.slate600 }]}>Decline</Text>
                </Pressable>
                <Pressable style={[s.btn, { backgroundColor: colors.primary }]} onPress={() => acceptOrder(newOrderAlert.orderId)}>
                  <Check size={20} color={colors.white} />
                  <Text style={[s.btnText, { color: colors.white }]}>Accept</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>

      <Modal visible={!!returnOtpAlert} transparent animationType="fade" statusBarTranslucent onRequestClose={dismissReturnOtp}>
        <View style={s.back}>
          {returnOtpAlert ? (
            <View style={[s.box, { borderColor: colors.brand100 }]}>
              <View style={[s.circle, { backgroundColor: colors.brand50 }]}>
                <Truck size={40} color={colors.brand600} />
              </View>
              <Text style={s.title}>Rider at Store!</Text>
              <Text style={s.text}>
                A rider is at your store for Return <Text style={{ color: colors.brand600, fontFamily: fonts.bold }}>#{returnOtpAlert.orderId}</Text>. Please share the OTP below:
              </Text>
              <View style={s.otpRow}>
                {String(returnOtpAlert.otp || "").split("").map((ch, i) => (
                  <View key={i} style={s.otpBox}>
                    <Text style={s.otpText}>{ch}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.note}>Confirm receipt of the product by sharing this code.</Text>
              <Pressable style={[s.btn, { backgroundColor: colors.primary, alignSelf: "stretch" }]} onPress={dismissReturnOtp}>
                <Text style={[s.btnText, { color: colors.white, textTransform: "uppercase", letterSpacing: 1.5, fontSize: 12 }]}>Dismiss Alert</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: "rgba(15,23,42,0.6)", alignItems: "center", justifyContent: "center", padding: 16 },
  box: { width: "100%", maxWidth: 420, backgroundColor: colors.white, borderRadius: 24, padding: 28, alignItems: "center", borderWidth: 1, borderColor: colors.slate100 },
  circle: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  title: { fontFamily: fonts.black, fontSize: 24, color: colors.slate900, marginBottom: 8, textAlign: "center" },
  text: { fontFamily: fonts.medium, fontSize: 15, color: colors.slate600, marginBottom: 20, textAlign: "center", lineHeight: 22 },
  bar: { width: "100%", height: 10, borderRadius: 5, backgroundColor: colors.slate100, overflow: "hidden", marginBottom: 20 },
  barFill: { height: "100%", borderRadius: 5 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 28 },
  time: { fontFamily: fonts.bold, fontSize: 15, color: colors.slate700 },
  btns: { flexDirection: "row", gap: 14, width: "100%" },
  btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 16, borderRadius: 16 },
  btnText: { fontFamily: fonts.bold, fontSize: 15 },
  otpRow: { flexDirection: "row", gap: 10, marginBottom: 24, justifyContent: "center" },
  otpBox: { width: 52, height: 64, borderRadius: 16, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.brand100, borderBottomWidth: 4, borderBottomColor: colors.brand600, alignItems: "center", justifyContent: "center" },
  otpText: { fontFamily: fonts.black, fontSize: 32, color: colors.slate900 },
  note: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500, fontStyle: "italic", marginBottom: 24, textAlign: "center" },
});

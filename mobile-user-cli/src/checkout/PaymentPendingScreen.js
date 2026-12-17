import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, Animated, Easing, ActivityIndicator, AppState, BackHandler, StyleSheet } from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BadgeCheck, CheckCircle2, Clock, ShieldCheck, ShoppingBag, XCircle } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { paymentPendingView } from "../utils/upiPending";
import { colors, fonts } from "../theme";

// Port of customer/pages/PaymentPendingPage.jsx: the waiting page for a UPI QR payment (admin approves within 48 h).
const POLL_MS = 6000;

function Step({ done, active, title, text }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active, spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View
        style={[
          styles.stepDot,
          done ? { borderColor: "#059669", backgroundColor: "#059669" } : active ? { borderColor: "#F59E0B", backgroundColor: "#FFFBEB" } : { borderColor: colors.slate200, backgroundColor: "#fff" },
        ]}
      >
        {done ? (
          <CheckCircle2 size={16} color="#fff" />
        ) : active ? (
          <Animated.View style={{ transform: [{ rotate }] }}>
            <ActivityIndicator size="small" color="#D97706" />
          </Animated.View>
        ) : (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.slate200 }} />
        )}
      </View>
      <View style={{ paddingBottom: 20, flex: 1 }}>
        <Text style={[styles.stepTitle, !(done || active) && { color: colors.slate400 }]}>{title}</Text>
        <Text style={styles.stepText}>{text}</Text>
      </View>
    </View>
  );
}

function Pulse() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 2200, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a]);
  const scale = a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] });
  const opacity = a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] });
  const rotate = a.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={{ width: 112, height: 112, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 56, backgroundColor: "rgba(253,230,138,0.6)", transform: [{ scale }], opacity }]} />
      <View style={{ position: "absolute", top: 12, left: 12, right: 12, bottom: 12, borderRadius: 50, backgroundColor: "rgba(253,230,138,0.8)" }} />
      <View style={styles.clockCircle}>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Clock size={30} color="#D97706" />
        </Animated.View>
      </View>
    </View>
  );
}

export default function PaymentPendingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orderId: rawId } = useLocalSearchParams();
  const orderId = String(rawId || "");
  const [order, setOrder] = useState(null);
  const [failed, setFailed] = useState(false);
  const redirected = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await customerApi.getOrderDetails(orderId);
      if (res.data?.result) {
        setOrder(res.data.result);
        setFailed(false);
      }
    } catch {
      setFailed(true);
    }
  }, [orderId]);

  // poll while the app is in front; stop when it goes to the background
  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (AppState.currentState === "active") load();
    }, POLL_MS);
    const sub = AppState.addEventListener("change", (s) => s === "active" && load());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [load]);

  // Android back goes to My Orders (never back into the finished payment page)
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        router.replace("/orders");
        return true;
      });
      return () => sub.remove();
    }, [router]),
  );

  const view = paymentPendingView(order);

  useEffect(() => {
    if (view !== "approved" || redirected.current) return undefined;
    const t = setTimeout(() => {
      redirected.current = true;
      router.replace(`/orders/${order?.orderId || orderId}`);
    }, 2600);
    return () => clearTimeout(t);
  }, [view, order, orderId, router]);

  const amount = order?.pricing?.total ?? order?.total ?? 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#F5F7FA" }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 96 }}>
      <View style={{ maxWidth: 448, width: "100%", alignSelf: "center" }}>
        {view === "loading" && (
          <View style={{ alignItems: "center", gap: 12, paddingTop: 96 }}>
            <ActivityIndicator size="large" color={colors.slate500} />
            <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.slate500 }}>{failed ? "Could not load. Retrying..." : "Loading..."}</Text>
          </View>
        )}

        {view === "waiting" && (
          <>
            <View style={{ alignItems: "center" }}>
              <Pulse />
              <Text style={[styles.h1, { marginTop: 20 }]}>Waiting for payment approval</Text>
              <Text style={[styles.p, { marginTop: 8 }]}>We have got your payment details. As soon as our team approves the payment, your order will be placed and sent to the seller.</Text>
              <Text style={[styles.p, { marginTop: 4, color: "#047857", fontFamily: fonts.semibold }]}>Please do not worry and do not pay again.</Text>
            </View>

            <View style={styles.stepsCard}>
              <Step done title="Payment details sent" text={order?.utrNumber ? `UTR ${order.utrNumber}` : "We have your UTR"} />
              <Step active title="Admin is checking the payment" text="This is usually quick. It can take up to 48 hours." />
              <Step title="Order placed" text="Your order goes to the seller." />
              <Step title="Seller confirms" text="You will see it as Confirmed on My Orders." />
            </View>

            <View style={styles.amountRow}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ShieldCheck size={16} color="#065F46" />
                <Text style={styles.amountLabel}>AMOUNT PAID</Text>
              </View>
              <Text style={styles.amountValue}>₹{amount}</Text>
            </View>

            <View style={{ flexDirection: "row", gap: 12, marginTop: 20 }}>
              <Pressable onPress={() => router.replace("/orders")} style={[styles.btn, { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate300 }]}>
                <Text style={[styles.btnText, { color: colors.slate800 }]}>My orders</Text>
              </Pressable>
              <Pressable onPress={() => router.replace("/")} style={[styles.btn, { backgroundColor: colors.slate900, flexDirection: "row", gap: 8 }]}>
                <ShoppingBag size={16} color="#fff" />
                <Text style={[styles.btnText, { color: "#fff" }]}>Keep shopping</Text>
              </Pressable>
            </View>
            <Text style={{ marginTop: 12, textAlign: "center", fontFamily: fonts.regular, fontSize: 11.5, color: colors.slate400 }}>You can close this page. We will tell you when it is approved.</Text>
          </>
        )}

        {view === "approved" && (
          <View style={{ alignItems: "center", paddingTop: 64 }}>
            <View style={[styles.bigCircle, { backgroundColor: "#D1FAE5", width: 96, height: 96, borderRadius: 48 }]}>
              <BadgeCheck size={52} color="#059669" />
            </View>
            <Text style={[styles.h1, { marginTop: 20, fontSize: 21 }]}>Payment approved</Text>
            <Text style={[styles.p, { marginTop: 8, fontSize: 14 }]}>Your order is placed and sent to the seller.</Text>
            <Text style={{ marginTop: 4, fontFamily: fonts.regular, fontSize: 12, color: colors.slate400 }}>Opening your order...</Text>
          </View>
        )}

        {view === "rejected" && (
          <View style={{ alignItems: "center", paddingTop: 56 }}>
            <View style={[styles.bigCircle, { backgroundColor: "#FFE4E6" }]}>
              <XCircle size={44} color="#E11D48" />
            </View>
            <Text style={[styles.h1, { marginTop: 20 }]}>Payment could not be verified</Text>
            {order?.paymentRejectedReason ? <Text style={[styles.p, { marginTop: 8, fontSize: 13 }]}>Reason: {order.paymentRejectedReason}</Text> : null}
            <Text style={[styles.p, { marginTop: 8, fontSize: 13 }]}>If you have paid, please enter the correct 12-digit UTR again.</Text>
            <Pressable onPress={() => router.replace(`/orders/${order?.orderId || orderId}`)} style={[styles.btn, { backgroundColor: colors.slate900, alignSelf: "stretch", marginTop: 20 }]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>Enter UTR again</Text>
            </Pressable>
          </View>
        )}

        {view === "cancelled" && (
          <View style={{ alignItems: "center", paddingTop: 56 }}>
            <View style={[styles.bigCircle, { backgroundColor: colors.slate200 }]}>
              <XCircle size={44} color={colors.slate600} />
            </View>
            <Text style={[styles.h1, { marginTop: 20 }]}>Order cancelled</Text>
            <Text style={[styles.p, { marginTop: 8, fontSize: 13 }]}>The payment was not verified in time. If you have paid, please contact support with your UTR.</Text>
            <Pressable onPress={() => router.replace("/orders")} style={[styles.btn, { backgroundColor: colors.slate900, alignSelf: "stretch", marginTop: 20 }]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>My orders</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stepTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  stepText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 },
  stepsCard: { marginTop: 24, borderRadius: 16, borderWidth: 1, borderColor: colors.slate200, backgroundColor: "#fff", padding: 16, shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  clockCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", elevation: 4 },
  h1: { fontFamily: fonts.extrabold, fontSize: 20, color: colors.slate900, textAlign: "center" },
  p: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.slate600, textAlign: "center", lineHeight: 21 },
  amountRow: { marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 16, borderWidth: 1, borderColor: "#A7F3D0", backgroundColor: "#ECFDF5", paddingHorizontal: 16, paddingVertical: 12 },
  amountLabel: { fontFamily: fonts.bold, fontSize: 12, color: "#065F46", letterSpacing: 0.6 },
  amountValue: { fontFamily: fonts.black, fontSize: 18, color: "#047857" },
  btn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: fonts.bold, fontSize: 14 },
  bigCircle: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center" },
});

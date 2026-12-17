import { useEffect, useRef, useState, useCallback } from "react";
import { View, Text, Pressable, Animated, Easing, ActivityIndicator, BackHandler, StyleSheet } from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check, X, AlertTriangle, ArrowRight, RefreshCcw } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { colors, fonts } from "../theme";

// Port of customer/pages/PaymentStatusPage.jsx: after Razorpay, ask the server every 3 s (max 10 times).
const MAX_RETRIES = 10;
const POLL_MS = 3000;

export default function PaymentStatusScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { merchantOrderId: rawId } = useLocalSearchParams();
  const merchantOrderId = rawId ? String(rawId) : "";

  const [status, setStatus] = useState("verifying"); // verifying | success | failure | timeout
  const [orderDetails, setOrderDetails] = useState(null);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const timer = useRef(null);
  const redirectTimer = useRef(null);
  const retryRef = useRef(0);
  const inFlight = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const bump = () => {
    retryRef.current += 1;
    setRetryCount(retryRef.current);
    if (retryRef.current >= MAX_RETRIES) {
      setStatus("timeout");
      stop();
    }
  };

  const verify = useCallback(async () => {
    if (inFlight.current) return;
    if (!merchantOrderId) {
      setStatus("failure");
      setError("Missing Order ID");
      return;
    }
    inFlight.current = true;
    try {
      const response = await customerApi.verifyPaymentStatus(merchantOrderId);
      if (response.data?.success) {
        const paymentStatus = response.data.result.status;
        const payment = response.data.result.payment;
        setOrderDetails(payment);
        if (paymentStatus === "CAPTURED") {
          setStatus("success");
          stop();
          if (!redirectTimer.current) {
            redirectTimer.current = setTimeout(() => router.replace(`/orders/${payment.order || payment.publicOrderId}`), 4000);
          }
        } else if (paymentStatus === "FAILED" || paymentStatus === "CANCELLED") {
          setStatus("failure");
          stop();
        } else {
          bump();
        }
      }
    } catch (err) {
      const code = err?.response?.status;
      if (!err?.response) {
        setStatus("timeout");
        setError("Cannot reach the server. Please check your internet and try again.");
        stop();
      } else if (code === 401) {
        setStatus("failure");
        setError("Your session is missing or expired. Please log in again and check the order from My Orders.");
        stop();
      } else {
        bump();
      }
    } finally {
      inFlight.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchantOrderId, router]);

  const start = useCallback(() => {
    stop();
    verify();
    timer.current = setInterval(verify, POLL_MS);
  }, [verify]);

  useEffect(() => {
    if (merchantOrderId) start();
    else {
      setStatus("failure");
      setError("Invalid payment reference");
    }
    return () => {
      stop();
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, [merchantOrderId, start]);

  // Android back: to My Orders (the payment page is finished)
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        router.replace("/orders");
        return true;
      });
      return () => sub.remove();
    }, [router]),
  );

  useEffect(() => {
    Animated.timing(progress, { toValue: retryCount / MAX_RETRIES, duration: 300, easing: Easing.linear, useNativeDriver: false }).start();
  }, [retryCount, progress]);

  const handleManualRetry = () => {
    retryRef.current = 0;
    setRetryCount(0);
    setError("");
    setStatus("verifying");
    start();
  };

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <View style={{ flex: 1, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
      <View style={styles.card}>
        <View style={{ alignItems: "center", marginBottom: 32 }}>
          {status === "verifying" && (
            <View style={[styles.icon, { backgroundColor: colors.brand50 }]}>
              <ActivityIndicator size="large" color={colors.brand500} />
            </View>
          )}
          {status === "success" && (
            <View style={[styles.icon, { backgroundColor: "#D1FAE5" }]}>
              <Check size={40} color="#059669" strokeWidth={3} />
            </View>
          )}
          {status === "failure" && (
            <View style={[styles.icon, { backgroundColor: "#FFE4E6" }]}>
              <X size={40} color="#E11D48" strokeWidth={3} />
            </View>
          )}
          {status === "timeout" && (
            <View style={[styles.icon, { backgroundColor: "#FEF3C7" }]}>
              <AlertTriangle size={40} color="#D97706" strokeWidth={3} />
            </View>
          )}
        </View>

        {status === "verifying" && (
          <View style={{ alignItems: "center" }}>
            <Text style={styles.title}>VERIFYING PAYMENT</Text>
            <Text style={styles.sub}>Please wait while we confirm your transaction with Razorpay. Do not refresh or go back.</Text>
          </View>
        )}

        {status === "success" && (
          <View style={{ alignItems: "center", alignSelf: "stretch" }}>
            <Text style={styles.title}>ORDER CONFIRMED!</Text>
            <Text style={[styles.kicker, { color: "#059669" }]}>PAYMENT SUCCESSFUL</Text>
            <View style={styles.idBox}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <Text style={styles.idLabel}>ORDER ID</Text>
                <Text style={styles.idValue}>#{String(merchantOrderId).slice(-8).toUpperCase()}</Text>
              </View>
              <View style={{ height: 1, backgroundColor: colors.slate200, marginBottom: 8 }} />
              <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 }}>Redirecting to your order details in 4 seconds...</Text>
            </View>
            <Pressable onPress={() => router.replace("/orders")} style={[styles.btn, { backgroundColor: "#059669", flexDirection: "row", gap: 8 }]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>Go to My Orders</Text>
              <ArrowRight size={18} color="#fff" />
            </Pressable>
          </View>
        )}

        {status === "failure" && (
          <View style={{ alignItems: "center", alignSelf: "stretch" }}>
            <Text style={styles.title}>PAYMENT FAILED</Text>
            <Text style={[styles.kicker, { color: "#E11D48" }]}>{(error || "Transaction Rejected").toUpperCase()}</Text>
            <Text style={[styles.sub, { marginBottom: 32 }]}>The payment did not complete. If your bank debited money, check the payment status before trying again.</Text>
            <View style={{ gap: 12, alignSelf: "stretch" }}>
              <Pressable onPress={() => router.replace(orderDetails?.order ? `/orders/${orderDetails.order}` : "/orders")} style={[styles.btn, { backgroundColor: colors.slate900 }]}>
                <Text style={[styles.btnText, { color: "#fff" }]}>Try Again</Text>
              </Pressable>
              <Pressable onPress={() => router.replace("/")} style={[styles.btn, { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200 }]}>
                <Text style={[styles.btnText, { color: colors.slate600 }]}>Back to Home</Text>
              </Pressable>
            </View>
          </View>
        )}

        {status === "timeout" && (
          <View style={{ alignItems: "center", alignSelf: "stretch" }}>
            <Text style={styles.title}>PAYMENT PENDING</Text>
            <Text style={[styles.kicker, { color: "#D97706" }]}>AWAITING CONFIRMATION</Text>
            <View style={[styles.idBox, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A", flexDirection: "row", gap: 12, alignItems: "flex-start" }]}>
              <AlertTriangle size={18} color="#D97706" style={{ marginTop: 2 }} />
              <Text style={{ flex: 1, fontFamily: fonts.medium, fontSize: 12, color: "#92400E", lineHeight: 18 }}>
                {error || "We haven't received confirmation from Razorpay yet. This sometimes happens due to bank delays. Please check your order history in a few minutes."}
              </Text>
            </View>
            <View style={{ gap: 12, alignSelf: "stretch" }}>
              <Pressable onPress={handleManualRetry} style={[styles.btn, { backgroundColor: "#D97706", flexDirection: "row", gap: 8 }]}>
                <RefreshCcw size={18} color="#fff" />
                <Text style={[styles.btnText, { color: "#fff" }]}>Check Again</Text>
              </Pressable>
              <Pressable onPress={() => router.replace("/orders")} style={[styles.btn, { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200 }]}>
                <Text style={[styles.btnText, { color: colors.slate600 }]}>View Order History</Text>
              </Pressable>
            </View>
          </View>
        )}

        {status === "verifying" && (
          <View style={styles.progressTrack}>
            <Animated.View style={{ height: 4, width: barWidth, backgroundColor: colors.brand500 }} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { maxWidth: 448, width: "100%", backgroundColor: "#fff", borderRadius: 40, padding: 32, borderWidth: 1, borderColor: colors.slate100, alignItems: "center", overflow: "hidden", elevation: 8, shadowColor: "#94A3B8", shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  icon: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 24, color: colors.slate800, marginBottom: 8, textAlign: "center" },
  sub: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500, textAlign: "center", lineHeight: 21 },
  kicker: { fontFamily: fonts.black, fontSize: 14, letterSpacing: 1, marginBottom: 24, textAlign: "center" },
  idBox: { backgroundColor: colors.slate50, borderRadius: 16, padding: 16, marginBottom: 32, borderWidth: 1, borderColor: colors.slate100, alignSelf: "stretch" },
  idLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, letterSpacing: 1.5 },
  idValue: { fontFamily: fonts.black, fontSize: 12, color: colors.slate700 },
  btn: { height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
  btnText: { fontFamily: fonts.bold, fontSize: 14 },
  progressTrack: { position: "absolute", bottom: 0, left: 0, right: 0, height: 4, backgroundColor: colors.slate100 },
});

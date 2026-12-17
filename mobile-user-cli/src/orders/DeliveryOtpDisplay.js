import { useEffect, useRef, useState } from "react";
import { View, Text, AppState, StyleSheet } from "react-native";
import { CheckCircle, Clock, MapPin, Shield } from "lucide-react-native";
import { onCustomerOtp, onDeliveryOtpGenerated, onDeliveryOtpValidated, getOrderSocket } from "../realtime/orderSocket";
import { colors, fonts } from "../theme";

// Port of customer/components/DeliveryOtpDisplay.jsx: the delivery OTP (live over the socket), 10 minute timer,
// hidden while the app is in the background. Nothing is logged.
const matchesOrderIdentifier = (payloadOrderId, identifiers = []) => {
  const p = String(payloadOrderId || "").trim().toUpperCase();
  if (!p) return false;
  return identifiers
    .map((v) => String(v || "").trim().toUpperCase())
    .filter(Boolean)
    .some((id) => id === p || p.endsWith(id) || id.endsWith(p));
};

const remainingFrom = (expiresAt) => {
  if (!expiresAt) return 600;
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
};

export default function DeliveryOtpDisplay({ orderId, checkoutGroupId = null, initialOtp = null }) {
  const [otpData, setOtpData] = useState(() => (initialOtp && (initialOtp.code || initialOtp.otp) ? { otp: initialOtp.code || initialOtp.otp, expiresAt: initialOtp.expiresAt, deliveryPersonNearby: true } : null));
  const [isDelivered, setIsDelivered] = useState(false);
  const [isVisible, setIsVisible] = useState(AppState.currentState === "active");
  const [remaining, setRemaining] = useState(() => (initialOtp?.expiresAt ? remainingFrom(initialOtp.expiresAt) : 600));
  const timerRef = useRef(null);

  useEffect(() => {
    if (initialOtp && (initialOtp.code || initialOtp.otp)) {
      setOtpData({ otp: initialOtp.code || initialOtp.otp, expiresAt: initialOtp.expiresAt, deliveryPersonNearby: true });
      setIsDelivered(false);
      setRemaining(remainingFrom(initialOtp.expiresAt));
    }
  }, [initialOtp]);

  // Hide the OTP when the app goes to the background or the phone is locked
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setIsVisible(s === "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!orderId) return undefined;
    getOrderSocket();
    const accepted = [orderId, checkoutGroupId];
    const offGenerated = onDeliveryOtpGenerated((payload) => {
      if (matchesOrderIdentifier(payload?.orderId, accepted)) {
        setOtpData({ otp: payload.otp, expiresAt: payload.expiresAt, deliveryPersonNearby: payload.deliveryPersonNearby });
        setIsDelivered(false);
        setRemaining(remainingFrom(payload.expiresAt));
      }
    });
    const offCustomerOtp = onCustomerOtp((payload) => {
      if (matchesOrderIdentifier(payload?.orderId, accepted) && (payload?.code || payload?.otp)) {
        const expiresAt = payload.expiresAt || new Date(Date.now() + 600000).toISOString();
        setOtpData({ otp: payload.otp || payload.code, expiresAt, deliveryPersonNearby: true });
        setIsDelivered(false);
        setRemaining(remainingFrom(expiresAt));
      }
    });
    const offValidated = onDeliveryOtpValidated((payload) => {
      if (matchesOrderIdentifier(payload?.orderId, accepted)) {
        setIsDelivered(true);
        setOtpData(null);
      }
    });
    return () => {
      offGenerated();
      offCustomerOtp();
      offValidated();
    };
  }, [orderId, checkoutGroupId]);

  useEffect(() => {
    if (!otpData || remaining <= 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      return undefined;
    }
    timerRef.current = setInterval(() => {
      setRemaining((prev) => {
        const next = prev - 1;
        if (next <= 0) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          setOtpData(null);
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [otpData, remaining]);

  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  if (isDelivered) {
    return (
      <View style={[styles.box, { backgroundColor: colors.brand50, borderColor: colors.brand200, padding: 24, alignItems: "center" }]}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.brand100, alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
          <CheckCircle size={40} color={colors.brand600} />
        </View>
        <Text style={{ fontFamily: fonts.bold, fontSize: 18, color: colors.brand900, marginBottom: 4 }}>Delivery Confirmed!</Text>
        <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.brand700 }}>Your order has been successfully delivered</Text>
      </View>
    );
  }

  if (otpData && isVisible) {
    const soon = remaining <= 120;
    return (
      <View style={{ gap: 16 }}>
        {otpData.deliveryPersonNearby && (
          <View style={[styles.box, { backgroundColor: colors.brand50, borderColor: colors.brand200, padding: 12, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12 }]}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brand100, alignItems: "center", justifyContent: "center" }}>
              <MapPin size={20} color={colors.brand600} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.brand900, letterSpacing: 0.8 }}>DELIVERY PARTNER NEARBY</Text>
              <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.brand700 }}>Within 0-120 meters of your location</Text>
            </View>
          </View>
        )}
        <View style={[styles.box, { padding: 24, alignItems: "center", backgroundColor: soon ? "#FFFBEB" : "#FAF5FF", borderColor: soon ? "#FCD34D" : "#E9D5FF" }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <Shield size={20} color={soon ? "#D97706" : "#9333EA"} />
            <Text style={{ fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8, color: soon ? "#92400E" : "#6B21A8" }}>DELIVERY OTP</Text>
          </View>
          <Text style={{ fontFamily: fonts.black, fontSize: 48, letterSpacing: 10, marginBottom: 12, color: soon ? "#451A03" : "#3B0764" }} accessibilityLabel="Delivery OTP">
            {otpData.otp}
          </Text>
          <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: soon ? "#B45309" : "#7E22CE" }}>Share this code with your delivery partner</Text>
        </View>
        <View style={[styles.box, { padding: 16, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: soon ? "#FFFBEB" : "#F9FAFB", borderColor: soon ? "#FDE68A" : "#E5E7EB" }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Clock size={16} color={soon ? "#D97706" : "#4B5563"} />
            <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: soon ? "#78350F" : "#374151" }}>{soon ? "Expiring Soon" : "Valid For"}</Text>
          </View>
          <Text style={{ fontFamily: fonts.bold, fontSize: 18, color: soon ? "#451A03" : "#111827" }}>{fmt(remaining)}</Text>
        </View>
        <View style={[styles.box, { padding: 12, borderRadius: 12, backgroundColor: "#F9FAFB", borderColor: "#E5E7EB" }]}>
          <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: "#4B5563", textAlign: "center" }}>🔒 This OTP is valid for 10 minutes and will be hidden when you switch apps</Text>
        </View>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16 },
});

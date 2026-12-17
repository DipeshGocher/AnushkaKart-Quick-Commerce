import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { deliveryApi } from "../api/deliveryApi";
import { toast } from "../utils/toast";
import { otpErrorMessage, structuredError } from "./otpErrors";
import { fonts } from "../theme";

// The big "generate / send OTP" button (web: a slide-to-confirm that is a plain tap). One tap = one request.
export default function DeliverySlideButton({ orderId, onSuccess, onError, isReturn = false, isReturnDrop = false, label = "SLIDE TO GENERATE OTP", color = "#000000" }) {
  const [loading, setLoading] = useState(false);
  useEffect(() => setLoading(false), [orderId]);

  const run = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = isReturnDrop
        ? await deliveryApi.requestReturnDropOtp(orderId, {})
        : isReturn
          ? await deliveryApi.requestReturnOtp(orderId, {})
          : await deliveryApi.requestDeliveryOtp(orderId, {});
      toast.success(res.data?.message || "OTP generated and sent to customer");
      onSuccess?.(res.data);
    } catch (error) {
      const code = structuredError(error).code;
      const msg = otpErrorMessage(error, "Failed to generate OTP");
      if (code === "PROXIMITY_OUT_OF_RANGE") toast.error(msg || "You are too far. You must be within 120m of the delivery location.");
      else if (code === "LOCATION_REQUIRED" || code === "LOCATION_STALE") toast.error(msg || "Location data is not available. Please ensure location tracking is enabled.");
      else if (code === "ORDER_NOT_FOUND") toast.error("Order not found. Please refresh and try again.");
      else if (code === "UNAUTHORIZED_DELIVERY") toast.error("This order is not assigned to you.");
      else toast.error(msg);
      onError?.(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Pressable onPress={run} disabled={loading} style={({ pressed }) => [s.btn, { backgroundColor: color, opacity: loading ? 0.7 : pressed ? 0.9 : 1 }]} accessibilityRole="button">
      {loading ? (
        <>
          <ActivityIndicator size="small" color="#fff" />
          <Text style={s.loadingText}>{isReturn ? "Requesting OTP..." : "Generating OTP..."}</Text>
        </>
      ) : (
        <>
          <Text style={s.text}>{label.replace("SLIDE TO ", "")}</Text>
          <ChevronRight size={20} color="#fff" />
        </>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { height: 56, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, elevation: 3 },
  text: { fontFamily: fonts.bold, fontSize: 16, color: "#fff" },
  loadingText: { fontFamily: fonts.medium, fontSize: 14, color: "#fff", marginLeft: 6 },
});

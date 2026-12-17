import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AlertCircle, CheckCircle } from "lucide-react-native";
import OtpBoxes from "../components/OtpBoxes";
import { deliveryApi } from "../api/deliveryApi";
import { toast } from "../utils/toast";
import { otpErrorMessage, structuredError } from "./otpErrors";
import { colors, fonts } from "../theme";

const EMPTY = ["", "", "", ""];

// Four boxes where the rider types the code the customer (or the seller) tells them, with Confirm / Clear / Resend / Cancel.
export default function OtpInput({ orderId, isReturn = false, isReturnDrop = false, onSuccess, onError, onCancel }) {
  const [otp, setOtp] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [attempts, setAttempts] = useState(3);

  useEffect(() => {
    setOtp(EMPTY);
    setError(null);
    setAttempts(3);
    setLoading(false);
    setGenerating(false);
  }, [orderId]);

  const clear = () => {
    setOtp(EMPTY);
    setError(null);
  };

  const resend = async () => {
    if (!orderId || generating || loading) return;
    setGenerating(true);
    try {
      const res = isReturnDrop
        ? await deliveryApi.requestReturnDropOtp(orderId, {})
        : isReturn
          ? await deliveryApi.requestReturnOtp(orderId, {})
          : await deliveryApi.requestDeliveryOtp(orderId, {});
      toast.success(res.data?.message || "OTP generated successfully");
      clear();
    } catch (err) {
      const st = structuredError(err);
      if (st.code === "PROXIMITY_OUT_OF_RANGE") {
        const details = err.response?.data?.error?.details;
        const range = details?.requiredRange || "0-120m";
        toast.error(`You are too ${details?.currentDistance > 120 ? "far" : "close"}. You must be within ${range} of the location.`);
      } else {
        const msg = otpErrorMessage(err, "Failed to generate OTP");
        toast.error(msg);
        setError(msg);
      }
    } finally {
      setGenerating(false);
    }
  };

  const submit = async () => {
    if (loading) return;
    const code = otp.join("");
    if (code.length !== 4) {
      setError("Please enter all 4 digits");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = isReturnDrop
        ? await deliveryApi.verifyReturnDropOtp(orderId, { code })
        : isReturn
          ? await deliveryApi.verifyReturnOtp(orderId, { otp: code })
          : await deliveryApi.verifyDeliveryOtp(orderId, { code });
      toast.success(res.data?.message || (isReturnDrop ? "Seller confirmed! Return complete." : isReturn ? "Return pickup verified!" : "Order delivered successfully!"));
      onSuccess?.(res.data);
    } catch (err) {
      const st = structuredError(err);
      const remaining = st.attemptsRemaining;
      if (typeof remaining === "number") setAttempts(remaining);
      let msg;
      let wipe = false;
      switch (st.code) {
        case "OTP_MISMATCH":
          msg = `Incorrect OTP. ${remaining} attempt${remaining !== 1 ? "s" : ""} remaining.`;
          wipe = true;
          break;
        case "OTP_EXPIRED":
          msg = "OTP has expired. Please generate a new one.";
          break;
        case "OTP_CONSUMED":
          msg = "OTP was already used. Please generate a new one.";
          break;
        case "MAX_ATTEMPTS_EXCEEDED":
          msg = "Maximum attempts exceeded. Please contact supervisor.";
          break;
        case "OTP_INVALID_FORMAT":
          msg = "Invalid OTP format. Please enter 4 digits.";
          wipe = true;
          break;
        case "OTP_NOT_FOUND":
          msg = "No active OTP found. Please generate one first.";
          break;
        default:
          msg = otpErrorMessage(err, "Failed to validate OTP");
      }
      setError(msg);
      toast.error(msg);
      if (wipe) setOtp(EMPTY);
      onError?.(err);
    } finally {
      setLoading(false);
    }
  };

  const complete = otp.every((d) => d !== "");
  const off = !complete || loading || generating;

  return (
    <View style={{ gap: 20 }}>
      <View style={{ alignItems: "center" }}>
        <Text style={s.title}>{isReturnDrop ? "Enter Seller OTP" : isReturn ? "Enter Return OTP" : "Enter Delivery OTP"}</Text>
        <Text style={s.sub}>{isReturnDrop ? "Ask the seller for the 4-digit return confirmation code" : "Ask the customer for the 4-digit code"}</Text>
      </View>

      <OtpBoxes value={otp} onChange={(v) => { setOtp(v); setError(null); }} autoFocus disabled={loading} error={Boolean(error)} />

      {error ? (
        <View style={s.err}>
          <AlertCircle size={20} color="#DC2626" />
          <Text style={s.errText}>{error}</Text>
        </View>
      ) : null}

      {attempts < 3 && attempts > 0 ? (
        <View style={s.warn}>
          <Text style={s.warnText}>{attempts} attempt{attempts !== 1 ? "s" : ""} remaining</Text>
        </View>
      ) : null}

      <Pressable onPress={submit} disabled={off} style={[s.submit, off ? { backgroundColor: "#E5E7EB" } : { backgroundColor: colors.primary }]} accessibilityRole="button">
        {loading ? (
          <>
            <ActivityIndicator size="small" color="#4B5563" />
            <Text style={[s.submitText, { color: "#4B5563" }]}>Validating...</Text>
          </>
        ) : (
          <>
            <CheckCircle size={20} color={off ? "#4B5563" : "#fff"} />
            <Text style={[s.submitText, { color: off ? "#4B5563" : "#fff" }]}>{isReturnDrop ? "Confirm Return Delivery" : isReturn ? "Confirm Pickup" : "Confirm Delivery"}</Text>
          </>
        )}
      </Pressable>

      <Pressable onPress={clear} disabled={loading || otp.every((d) => !d)} style={[s.soft, (loading || otp.every((d) => !d)) && { opacity: 0.5 }]} accessibilityRole="button">
        <Text style={s.softText}>Clear</Text>
      </Pressable>

      <Pressable onPress={resend} disabled={loading || generating} style={[s.resend, (loading || generating) && { opacity: 0.5 }]} accessibilityRole="button">
        {generating ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        <Text style={s.resendText}>{generating ? "Sending..." : "Resend OTP"}</Text>
      </Pressable>

      {onCancel ? (
        <Pressable onPress={onCancel} disabled={loading} style={[s.cancel, loading && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={s.cancelText}>Cancel</Text>
        </Pressable>
      ) : null}

      <View style={s.help}>
        <Text style={s.helpText}>💡 The customer will see this OTP on their app when you're nearby</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 18, color: "#111827", marginBottom: 4 },
  sub: { fontFamily: fonts.regular, fontSize: 14, color: "#4B5563", textAlign: "center" },
  err: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#FEF2F2", borderWidth: 1, borderColor: "#FECACA", borderRadius: 12, padding: 12 },
  errText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: "#991B1B" },
  warn: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A", borderRadius: 12, padding: 12, alignItems: "center" },
  warnText: { fontFamily: fonts.medium, fontSize: 14, color: "#92400E" },
  submit: { height: 48, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.bold, fontSize: 14 },
  soft: { height: 40, borderRadius: 12, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center" },
  softText: { fontFamily: fonts.medium, fontSize: 14, color: "#374151" },
  resend: { height: 40, borderRadius: 12, backgroundColor: "rgba(102,102,255,0.1)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  resendText: { fontFamily: fonts.medium, fontSize: 14, color: colors.primary },
  cancel: { height: 40, alignItems: "center", justifyContent: "center" },
  cancelText: { fontFamily: fonts.medium, fontSize: 14, color: "#4B5563" },
  help: { backgroundColor: colors.brand50, borderWidth: 1, borderColor: colors.brand200, borderRadius: 12, padding: 12 },
  helpText: { fontFamily: fonts.regular, fontSize: 12, color: "#4F4FDD", textAlign: "center" },
});

import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Keyboard } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import AuthShell from "../components/AuthShell";
import PrimaryButton from "../components/PrimaryButton";
import { customerApi } from "../api/customerApi";
import { apiErrorMessage } from "../api/client";
import { invalidateCache } from "../api/dedupe";
import { useAuth } from "../auth/AuthContext";
import { toast } from "../utils/toast";
import { colors, fonts, radius } from "../theme";

const BLOCKED_FROM = ["/login", "/signup", "/verify-otp"];

export default function VerifyOtpScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const params = useLocalSearchParams();
  const phone = typeof params.phone === "string" ? params.phone : "";
  const name = typeof params.name === "string" ? params.name : "";
  const isLogin = params.isLogin !== "0";
  const from = typeof params.from === "string" ? params.from : "";

  const [digits, setDigits] = useState(["", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  // The server allows one new OTP every 60 seconds; the countdown follows it.
  const [timer, setTimer] = useState(() => {
    const left = Number(params.cooldown);
    return Number.isFinite(left) && left > 0 ? Math.min(Math.ceil(left), 60) : 60;
  });
  const refs = useRef([]);

  useEffect(() => {
    if (!phone) router.replace("/login");
  }, [phone, router]);

  useEffect(() => {
    if (phone) setTimeout(() => refs.current[0]?.focus(), 150);
  }, [phone]);

  useEffect(() => {
    if (timer <= 0) return undefined;
    const id = setInterval(() => setTimer((t) => t - 1), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const close = () => {
    Keyboard.dismiss();
    const protectedFrom = /^\/(cart|wishlist|orders|transactions|addresses|settings|help|chat|checkout|profile|wallet|notifications)(\/|$)/.test(from.split("?")[0]);
    if (from && !protectedFrom && !BLOCKED_FROM.includes(from)) router.replace(from);
    else router.replace("/");
  };

  const changeNumber = () => {
    Keyboard.dismiss();
    router.replace({ pathname: isLogin ? "/login" : "/signup", params: { phone, name, from } });
  };

  const fill = (index, value) => {
    const cleaned = value.replace(/\D/g, "");
    const next = [...digits];
    if (!cleaned) {
      next[index] = "";
      setDigits(next);
      return;
    }
    // Several digits at once (paste / autofill): spread them over the boxes.
    for (let i = 0; i < cleaned.length && index + i < 4; i += 1) next[index + i] = cleaned[i];
    setDigits(next);
    const target = Math.min(index + cleaned.length, 3);
    refs.current[target]?.focus();
  };

  const onKeyPress = (index, e) => {
    if (e.nativeEvent.key === "Backspace" && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = "";
      setDigits(next);
      refs.current[index - 1]?.focus();
    }
  };

  const verify = async () => {
    Keyboard.dismiss();
    const otp = digits.join("");
    if (otp.length !== 4) return toast.error("Please enter a valid 4-digit OTP");
    setLoading(true);
    try {
      const res = await customerApi.verifyOtp({ phone, otp });
      const { token, customer } = res.data.result;
      invalidateCache("/customer/profile");
      await login({ token, customer });
      const blocked = !from || BLOCKED_FROM.includes(from);
      router.replace(blocked ? "/" : from);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Invalid OTP"));
      refs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (timer > 0 || resending) return;
    setResending(true);
    try {
      if (isLogin) await customerApi.sendLoginOtp({ phone });
      else await customerApi.sendSignupOtp({ name, phone });
      toast.success("OTP sent successfully!");
      setTimer(60);
      setDigits(["", "", "", ""]);
      refs.current[0]?.focus();
    } catch (error) {
      const msg = error?.response?.data?.message;
      const wait = /wait\s+(\d+)\s*s/i.exec(msg || "");
      if (error?.response?.status === 429 && wait) setTimer(Number(wait[1]));
      toast.error(apiErrorMessage(error, "Failed to resend OTP"));
    } finally {
      setResending(false);
    }
  };

  if (!phone) return null;
  const complete = digits.every((d) => d !== "");

  return (
    <AuthShell title="Verify with OTP" subtitle={`Sent to +91 ${phone}`} onClose={close}>
      <View style={{ gap: 24 }}>
        <View style={styles.boxes}>
          {digits.map((d, i) => (
            <TextInput
              key={i}
              ref={(el) => (refs.current[i] = el)}
              value={d}
              onChangeText={(v) => fill(i, v)}
              onKeyPress={(e) => onKeyPress(i, e)}
              keyboardType="number-pad"
              maxLength={i === 0 ? 4 : 1}
              textContentType={i === 0 ? "oneTimeCode" : "none"}
              autoComplete={i === 0 ? "sms-otp" : "off"}
              accessibilityLabel={`OTP Digit ${i + 1}`}
              selectTextOnFocus
              style={[styles.box, d ? styles.boxFilled : null]}
            />
          ))}
        </View>
        <PrimaryButton label="Verify OTP" onPress={verify} disabled={!complete} loading={loading} />
        <Text
          onPress={resend}
          style={[styles.resend, timer > 0 || resending ? { color: colors.slate400 } : { color: colors.primary }]}
        >
          {resending ? "Please wait..." : timer > 0 ? `Resend Code in ${timer}s` : "Resend Code"}
        </Text>
        <Text onPress={changeNumber} style={styles.change}>Change Mobile Number</Text>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: "row", justifyContent: "center", gap: 12, marginVertical: 8 },
  box: { width: 56, height: 60, textAlign: "center", fontFamily: fonts.extrabold, fontSize: 24, color: colors.foreground, borderWidth: 2, borderColor: colors.slate300, borderRadius: radius.xl, backgroundColor: colors.slate50 },
  boxFilled: { borderColor: colors.primary, backgroundColor: "rgba(102,102,255,0.10)" },
  resend: { textAlign: "center", fontFamily: fonts.semibold, fontSize: 12 },
  change: { textAlign: "center", fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
});

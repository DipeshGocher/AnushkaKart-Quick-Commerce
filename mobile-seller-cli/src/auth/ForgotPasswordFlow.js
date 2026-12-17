import { useEffect, useRef, useState } from "react";
import { Text, View, StyleSheet } from "react-native";
import { Phone, Lock, CheckCircle, AlertCircle, Store } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { Button, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { toast } from "../utils/toast";

export const RESEND_SECONDS = 60;
export const MIN_PASSWORD_LENGTH = 8;

export const isValidMobile = (val) => /^\d{10}$/.test(String(val || ""));
export const maskMobile = (val) => {
  const v = String(val || "");
  return v.length === 10 ? `${v.slice(0, 2)}******${v.slice(-2)}` : v;
};

// The first thing wrong with the two password boxes, or "" when they are fine.
export const newPasswordProblem = (newPassword, confirmPassword) => {
  if (!newPassword) return "Please enter a new password";
  if (newPassword.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  if (newPassword.length > 128) return "Password is too long (max 128 characters)";
  if (newPassword !== confirmPassword) return "New password and confirm password do not match";
  return "";
};

/**
 * Seller forgot password (port of components/ForgotPasswordFlow.jsx), 3 steps through the registered mobile number:
 *  1. number -> OTP sent   2. OTP -> proves the number   3. new password twice -> saved
 */
export default function ForgotPasswordFlow({ onBack, onDone }) {
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [token, setToken] = useState("");
  const [account, setAccount] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const fail = (err, fallback) => setError(err?.response?.data?.message || fallback);

  // one request at a time (no double tap); a failed write is never retried by itself
  const run = async (fn) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const sendOtp = () =>
    isValidMobile(phone) &&
    run(async () => {
      try {
        await sellerApi.sendResetOtp({ channel: "phone", rawValue: phone });
        toast.success(`OTP sent to ${maskMobile(phone)}`);
        setOtp("");
        setWait(RESEND_SECONDS);
        setStep(2);
      } catch (err) {
        fail(err, "Could not send the OTP. Please try again.");
      }
    });

  const verifyOtp = () =>
    otp.length === 4 &&
    run(async () => {
      try {
        const res = await sellerApi.verifyResetOtp({ channel: "phone", rawValue: phone, otp });
        const result = res.data?.result || res.data?.data || {};
        setToken(result.verificationToken || "");
        setAccount(result.account || null);
        setStep(3);
      } catch (err) {
        fail(err, "Wrong or expired OTP");
      }
    });

  const resetPassword = () => {
    const problem = newPasswordProblem(newPassword, confirmPassword);
    if (problem) {
      setError(problem);
      return;
    }
    run(async () => {
      try {
        await sellerApi.resetPassword({ channel: "phone", rawValue: phone, token, newPassword });
        toast.success("Password changed. Please log in with your new password.");
        onDone?.(phone);
      } catch (err) {
        fail(err, "Could not change the password. Please try again.");
      }
    });
  };

  return (
    <View style={{ gap: 14 }}>
      {step === 1 && (
        <>
          <Text style={s.p}>Enter the mobile number you registered with. We will send an OTP to it.</Text>
          <TextField
            icon={Phone}
            keyboardType="number-pad"
            autoComplete="tel"
            maxLength={10}
            placeholder="Registered mobile number"
            value={phone}
            onChangeText={(v) => {
              setPhone(v.replace(/\D/g, "").slice(0, 10));
              if (error) setError("");
            }}
          />
          {phone ? (
            <View style={s.row}>
              {isValidMobile(phone) ? <CheckCircle size={14} color={colors.emerald600} /> : <AlertCircle size={14} color={colors.rose500} />}
              <Text style={[s.small, { color: isValidMobile(phone) ? colors.emerald600 : colors.rose500 }]}>
                {isValidMobile(phone) ? "10-digit mobile number" : "Enter your 10-digit mobile number"}
              </Text>
            </View>
          ) : null}
          <Button title="Send OTP" onPress={sendOtp} loading={busy} disabled={!isValidMobile(phone)} variant="dark" />
          <Button title="Back to Login" onPress={onBack} variant="soft" />
        </>
      )}

      {step === 2 && (
        <>
          <Text style={s.p}>
            We sent a 4-digit OTP to <Text style={{ fontFamily: fonts.bold, color: colors.slate900 }}>{maskMobile(phone)}</Text>.
          </Text>
          <TextField
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={4}
            placeholder="Enter 4-digit OTP"
            inputStyle={{ textAlign: "center", fontSize: 20, letterSpacing: 8, fontFamily: fonts.bold }}
            value={otp}
            onChangeText={(v) => {
              setOtp(v.replace(/\D/g, "").slice(0, 4));
              if (error) setError("");
            }}
          />
          <Button title="Verify OTP" onPress={verifyOtp} loading={busy} disabled={otp.length !== 4} variant="dark" />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text onPress={busy || wait > 0 ? undefined : sendOtp} style={[s.link, (busy || wait > 0) && { color: colors.slate400 }]}>
              {wait > 0 ? `Resend OTP in ${wait}s` : "Resend OTP"}
            </Text>
            <Text
              onPress={() => {
                setError("");
                setStep(1);
              }}
              style={[s.link, { color: colors.slate500 }]}
            >
              Change number
            </Text>
          </View>
        </>
      )}

      {step === 3 && (
        <>
          <View style={s.ok}>
            <CheckCircle size={20} color={colors.emerald600} />
            <View style={{ flex: 1 }}>
              <Text style={[s.okText, { fontFamily: fonts.bold }]}>Number verified: {maskMobile(phone)}</Text>
              {account?.name || account?.shopName ? (
                <View style={[s.row, { marginTop: 2 }]}>
                  <Store size={13} color="#064E3B" />
                  <Text style={[s.okText, { flex: 1 }]}>
                    This number belongs to <Text style={{ fontFamily: fonts.bold }}>{account.name || "your account"}</Text>
                    {account.shopName ? ` (${account.shopName})` : ""}
                  </Text>
                </View>
              ) : null}
              <Text style={[s.okText, { marginTop: 2 }]}>Now set a new password for this account.</Text>
            </View>
          </View>
          <TextField
            icon={Lock}
            secure
            autoComplete="new-password"
            maxLength={128}
            placeholder="New Password"
            value={newPassword}
            onChangeText={(v) => {
              setNewPassword(v);
              if (error) setError("");
            }}
          />
          <TextField
            icon={Lock}
            secure
            autoComplete="new-password"
            maxLength={128}
            placeholder="Confirm New Password"
            value={confirmPassword}
            onChangeText={(v) => {
              setConfirmPassword(v);
              if (error) setError("");
            }}
          />
          <Text style={s.small}>At least {MIN_PASSWORD_LENGTH} characters.</Text>
          <Button title="Reset Password" onPress={resetPassword} loading={busy} variant="dark" />
        </>
      )}

      {error ? (
        <Text accessibilityRole="alert" style={s.err}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  p: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate600, lineHeight: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  small: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate500 },
  link: { fontFamily: fonts.bold, fontSize: 12, color: "#6D28D9", padding: 4 },
  ok: { flexDirection: "row", gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#D1FAE5" },
  okText: { fontFamily: fonts.semibold, fontSize: 12, color: "#064E3B", lineHeight: 18 },
  err: { fontFamily: fonts.bold, fontSize: 12, color: colors.rose600, backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FFE4E6", borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10 },
});

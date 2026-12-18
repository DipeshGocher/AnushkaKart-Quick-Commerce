import { useState } from "react";
import { View, Text, StyleSheet, Keyboard } from "react-native";
import TextInput from "./TextInput";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { User, Phone, CheckCircle2 } from "lucide-react-native";
import AuthShell from "./AuthShell";
import PrimaryButton from "./PrimaryButton";
import { customerApi } from "../api/customerApi";
import { apiErrorMessage } from "../api/client";
import { toast } from "../utils/toast";
import { colors, fonts, radius } from "../theme";

const PROTECTED = ["/cart", "/wishlist", "/orders", "/transactions", "/addresses", "/settings", "/help", "/chat", "/checkout", "/profile", "/wallet", "/notifications"];
const isProtected = (path) => {
  const clean = String(path || "").split("?")[0];
  return PROTECTED.some((p) => clean === p || clean.startsWith(`${p}/`));
};

// Login and signup are the same card in the web app (CustomerAuth.jsx); `login` is true on /login.
export default function AuthLogin({ login }) {
  const router = useRouter();
  const params = useLocalSearchParams();
  const from = typeof params.from === "string" ? params.from : "";
  const [name, setName] = useState(typeof params.name === "string" ? params.name : "");
  const [phone, setPhone] = useState(typeof params.phone === "string" ? params.phone : "");
  const [loading, setLoading] = useState(false);

  const close = () => {
    if (from && !isProtected(from)) router.replace(from);
    else router.replace("/");
  };

  const toggle = () => {
    Keyboard.dismiss();
    router.replace({ pathname: login ? "/signup" : "/login", params: { name, phone, from } });
  };

  const goVerify = (extra = {}) =>
    router.push({ pathname: "/verify-otp", params: { phone, name: name.trim(), isLogin: login ? "1" : "0", from, ...extra } });

  const sendOtp = async () => {
    Keyboard.dismiss();
    if (phone.length !== 10) return toast.error("Enter valid 10-digit number");
    if (!login && !name.trim()) return toast.error("Please enter your full name");
    setLoading(true);
    try {
      if (login) await customerApi.sendLoginOtp({ phone });
      else await customerApi.sendSignupOtp({ name: name.trim(), phone });
      toast.success("OTP sent successfully!");
      goVerify();
    } catch (error) {
      const msg = error?.response?.data?.message;
      // "Please wait 27s before requesting another OTP": a code was sent a moment ago, so go to the code screen.
      const wait = /wait\s+(\d+)\s*s/i.exec(msg || "");
      if (error?.response?.status === 429 && wait) {
        toast.info("An OTP was already sent to this number. Enter it below.");
        goVerify({ cooldown: wait[1] });
      } else {
        toast.error(apiErrorMessage(error, "Failed to send OTP"));
      }
    } finally {
      setLoading(false);
    }
  };

  const phoneOk = phone.length === 10;
  const disabled = !phoneOk || (!login && !name.trim());

  return (
    <AuthShell
      title={login ? "Welcome Back" : "Create Account"}
      subtitle={login ? "Login to access your orders & deliveries" : "Enter your details to get started"}
      onClose={close}
      footer={
        <Text style={styles.footerText}>
          {login ? "Don't have an account? " : "Already have an account? "}
          <Text style={styles.link} onPress={toggle}>{login ? "Register" : "Login"}</Text>
        </Text>
      }
    >
      <View style={{ gap: 16 }}>
        {!login && (
          <View>
            <Text style={styles.label}>FULL NAME</Text>
            <View style={styles.field}>
              <View style={styles.iconBox}><User size={16} color={colors.primary} /></View>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Enter Full Name"
                placeholderTextColor={colors.slate400}
                style={[styles.input, { fontFamily: fonts.semibold }]}
                autoCapitalize="words"
              />
            </View>
          </View>
        )}
        <View>
          <Text style={styles.label}>PHONE NUMBER</Text>
          <View style={[styles.field, phoneOk && styles.fieldOk]}>
            <View style={styles.prefix}>
              <Phone size={16} color={colors.primary} />
              <Text style={styles.prefixText}>+91</Text>
            </View>
            <TextInput
              value={phone}
              onChangeText={(v) => setPhone(v.replace(/\D/g, "").slice(0, 10))}
              placeholder="Enter Phone Number"
              placeholderTextColor={colors.slate400}
              keyboardType="phone-pad"
              maxLength={10}
              autoComplete="tel"
              style={[styles.input, { fontFamily: fonts.bold }]}
            />
          </View>
          {!!phone && (
            <View style={styles.hint}>
              {phoneOk ? (
                <View style={styles.hintRow}>
                  <CheckCircle2 size={14} color="#059669" />
                  <Text style={styles.okText}>Standard 10-digit Mobile Number</Text>
                </View>
              ) : (
                <Text style={styles.hintText}>Enter 10-digit mobile number ({phone.length}/10)</Text>
              )}
            </View>
          )}
        </View>
        <View style={{ marginTop: 4 }}>
          <PrimaryButton label={login ? "Login Now" : "Register Now"} onPress={sendOtp} disabled={disabled} loading={loading} />
        </View>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, color: colors.foreground, marginBottom: 6, paddingHorizontal: 2 },
  field: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.slate200, borderRadius: radius.xl, backgroundColor: colors.slate50, overflow: "hidden" },
  fieldOk: { borderColor: "rgba(16,185,129,0.8)" },
  iconBox: { paddingLeft: 16, paddingRight: 8 },
  prefix: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 16, paddingRight: 12, paddingVertical: 14, borderRightWidth: 1, borderRightColor: "rgba(226,232,240,0.8)", backgroundColor: "rgba(241,245,249,0.6)" },
  prefixText: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate700 },
  input: { flex: 1, paddingHorizontal: 12, paddingVertical: 12, fontSize: 14, color: colors.foreground },
  hint: { marginTop: 6, paddingHorizontal: 4 },
  hintRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  okText: { fontFamily: fonts.semibold, fontSize: 12, color: "#059669" },
  hintText: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate400 },
  footerText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate500 },
  link: { fontFamily: fonts.bold, color: colors.primary },
});

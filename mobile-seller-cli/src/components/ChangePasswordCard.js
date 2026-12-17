import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { KeyRound, Lock } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import { Button, TextField } from "./ui";
import { colors, fonts, radius } from "../theme";
import { toast } from "../utils/toast";

export const MIN_PASSWORD_LENGTH = 8;

// Returns the first thing wrong with what the seller typed, or "" when it is fine to send.
export const passwordFormProblem = ({ currentPassword, newPassword, confirmPassword }) => {
  if (!currentPassword) return "Please enter your current password";
  if (!newPassword) return "Please enter a new password";
  if (newPassword.length < MIN_PASSWORD_LENGTH) return `New password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  if (newPassword.length > 128) return "New password is too long (max 128 characters)";
  if (newPassword === currentPassword) return "New password must be different from the current one";
  if (newPassword !== confirmPassword) return "New password and confirm password do not match";
  return "";
};

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" };

// Port of seller/components/ChangePasswordCard.jsx
export default function ChangePasswordCard() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    setOpen(false);
    setForm(EMPTY);
    setError("");
  };

  const set = (name) => (value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (error) setError("");
  };

  const handleSubmit = async () => {
    if (saving) return;
    const problem = passwordFormProblem(form);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await sellerApi.changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast.success("Password changed. Use the new password the next time you log in.");
      close();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not change the password. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.icon}>
          <KeyRound size={20} color="#D97706" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Password</Text>
          <Text style={s.sub}>Change the password you use to log in</Text>
        </View>
      </View>
      {!open ? (
        <>
          <Text style={s.help}>Your password is hidden for safety. Tap "Change password" to set a new one. You will need your current password.</Text>
          <Button title="CHANGE PASSWORD" variant="dark" small onPress={() => setOpen(true)} style={{ alignSelf: "flex-start" }} />
        </>
      ) : (
        <View style={{ gap: 14 }}>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>Current Password *</Text>
            <TextField icon={Lock} secure maxLength={128} placeholder="Your current password" value={form.currentPassword} onChangeText={set("currentPassword")} autoCapitalize="none" autoComplete="current-password" />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>New Password *</Text>
            <TextField icon={Lock} secure maxLength={128} placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} value={form.newPassword} onChangeText={set("newPassword")} autoCapitalize="none" autoComplete="new-password" />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>Confirm New Password *</Text>
            <TextField icon={Lock} secure maxLength={128} placeholder="Type it again" value={form.confirmPassword} onChangeText={set("confirmPassword")} autoCapitalize="none" autoComplete="new-password" />
          </View>
          {error ? <Text style={s.error}>{error}</Text> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button title="CANCEL" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={close} />
            <Button title={saving ? "SAVING..." : "SAVE NEW PASSWORD"} style={{ flex: 1.4 }} loading={saving} onPress={handleSubmit} />
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radius.xl, borderTopWidth: 4, borderTopColor: "#F59E0B", padding: 20, gap: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  icon: { height: 40, width: 40, borderRadius: radius.lg, backgroundColor: "#FEF3C7", alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.slate900 },
  sub: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  help: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, lineHeight: 18 },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  error: { fontFamily: fonts.bold, fontSize: 12, color: colors.rose600, backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FFE4E6", borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 12 },
});

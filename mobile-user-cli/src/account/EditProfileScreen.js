import { useState, useRef } from "react";
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, UserRound, Phone, Mail, FileText, Save, Lock } from "lucide-react-native";
import { useAuth } from "../auth/AuthContext";
import { customerApi } from "../api/customerApi";
import { toast } from "../utils/toast";
import { fonts } from "../theme";

// Port of customer/pages/EditProfilePage.jsx (login required: wrap with RequireAuth in the route file).
export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, setUser } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const busy = useRef(false);
  const [form, setForm] = useState({ name: user?.name || "", email: user?.email || "", bio: user?.bio || "" });
  const [focus, setFocus] = useState("");

  const goProfile = () => (router.canGoBack() ? router.back() : router.replace("/profile"));

  const submit = async () => {
    if (busy.current) return; // block double submit
    busy.current = true;
    setIsLoading(true);
    try {
      // The registered mobile number is never part of the payload.
      const response = await customerApi.updateProfile(form);
      const updated = response.data?.result || response.data?.data || response.data;
      if (updated && typeof updated === "object") setUser((prev) => ({ ...(prev || {}), ...updated }));
      toast.success("Profile updated successfully!");
      goProfile();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to update profile");
    } finally {
      busy.current = false;
      setIsLoading(false);
    }
  };

  const control = (key, extra) => [styles.control, focus === key && styles.controlFocus, extra];

  return (
    <KeyboardAvoidingView style={[styles.root, { paddingTop: insets.top }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <Pressable onPress={goProfile} hitSlop={6} style={styles.back} accessibilityLabel="Back">
          <ArrowLeft size={22} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>Profile Settings</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 120 }}>
        <View style={styles.card}>
          <View>
            <Text style={styles.label}>Full Name</Text>
            <View style={control("name")}>
              <UserRound size={16} color="#6666FF" />
              <TextInput
                style={styles.input}
                value={form.name}
                maxLength={50}
                onChangeText={(v) => setForm((f) => ({ ...f, name: v.replace(/[^a-zA-Z\s]/g, "") }))}
                onFocus={() => setFocus("name")}
                onBlur={() => setFocus("")}
                placeholder="Enter your name"
                placeholderTextColor="#94A3B8"
                autoCapitalize="words"
                autoComplete="name"
                returnKeyType="next"
              />
            </View>
          </View>

          <View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <Text style={[styles.label, { marginBottom: 0 }]}>Phone Number</Text>
              <View style={styles.lockPill}>
                <Lock size={10} color="#94A3B8" />
                <Text style={styles.lockPillText}>Non-editable</Text>
              </View>
            </View>
            <View style={[styles.control, { backgroundColor: "rgba(241,245,249,0.8)", justifyContent: "space-between" }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                <Phone size={16} color="#94A3B8" />
                <TextInput style={[styles.input, { color: "#475569", fontFamily: fonts.semibold }]} value={user?.phone || ""} editable={false} placeholder="Phone number" />
              </View>
              <Lock size={14} color="#94A3B8" />
            </View>
            <Text style={styles.hint}>Mobile number is permanently linked to your account and cannot be changed.</Text>
          </View>

          <View>
            <Text style={styles.label}>Email Address</Text>
            <View style={control("email")}>
              <Mail size={16} color="#6666FF" />
              <TextInput
                style={styles.input}
                value={form.email}
                onChangeText={(v) => setForm((f) => ({ ...f, email: v }))}
                onFocus={() => setFocus("email")}
                onBlur={() => setFocus("")}
                placeholder="Enter email address"
                placeholderTextColor="#94A3B8"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
              />
            </View>
          </View>

          <View>
            <Text style={styles.label}>Bio</Text>
            <View style={control("bio", { alignItems: "flex-start" })}>
              <FileText size={16} color="#6666FF" style={{ marginTop: 2 }} />
              <TextInput
                style={[styles.input, { height: 66, textAlignVertical: "top" }]}
                value={form.bio}
                onChangeText={(v) => setForm((f) => ({ ...f, bio: v }))}
                onFocus={() => setFocus("bio")}
                onBlur={() => setFocus("")}
                placeholder="Tell us about yourself..."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={3}
              />
            </View>
          </View>
        </View>

        <Pressable onPress={submit} disabled={isLoading} style={[styles.save, isLoading && { opacity: 0.5 }]}>
          {isLoading ? <ActivityIndicator size="small" color="#fff" /> : <Save size={20} color="#fff" />}
          <Text style={styles.saveText}>{isLoading ? "Saving..." : "Save Changes"}</Text>
        </Pressable>

        <Pressable onPress={goProfile} style={styles.cancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  back: { padding: 8, marginLeft: -8, borderRadius: 20 },
  title: { fontFamily: fonts.black, fontSize: 18, color: "#0F172A" },
  card: { backgroundColor: "#fff", borderRadius: 24, padding: 24, gap: 20, borderWidth: 1, borderColor: "#F1F5F9" },
  label: { fontFamily: fonts.bold, fontSize: 12, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 8 },
  control: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#F8FAFC", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0" },
  controlFocus: { borderColor: "#6666FF", backgroundColor: "#fff" },
  input: { flex: 1, padding: 0, fontFamily: fonts.medium, fontSize: 14, color: "#0F172A" },
  lockPill: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#F1F5F9", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  lockPillText: { fontFamily: fonts.semibold, fontSize: 11, color: "#94A3B8" },
  hint: { fontFamily: fonts.medium, fontSize: 11, color: "#94A3B8", marginTop: 6 },
  save: { marginTop: 20, paddingVertical: 16, backgroundColor: "#6666FF", borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: "#6666FF", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  saveText: { fontFamily: fonts.bold, fontSize: 15, color: "#fff" },
  cancel: { marginTop: 20, paddingVertical: 14, backgroundColor: "#fff", borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 16, alignItems: "center" },
  cancelText: { fontFamily: fonts.bold, fontSize: 15, color: "#334155" },
});

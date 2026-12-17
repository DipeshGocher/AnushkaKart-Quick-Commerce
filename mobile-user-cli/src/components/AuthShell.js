import { View, Text, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { Image } from "./Img";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { colors, fonts } from "../theme";

// The login / OTP card from the web app (components/ui/sign-in-card-2.jsx): logo, title, subtitle, form, footer.
export default function AuthShell({ title, subtitle, onClose, footer, children }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={[styles.close, { top: insets.top + 12 }]}>
        <X size={20} color={colors.slate800} strokeWidth={2.2} />
      </Pressable>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.head}>
          <Image source={require("../../assets/icon.png")} style={styles.logo} contentFit="contain" />
          {!!title && <Text style={styles.title}>{title}</Text>}
          {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        <View>{children}</View>
        {!!footer && <View style={styles.footer}>{footer}</View>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  close: { position: "absolute", left: 16, zIndex: 30, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24 },
  head: { alignItems: "center", marginBottom: 24 },
  logo: { height: 44, width: 44, marginBottom: 24 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: "#171923", marginBottom: 6, textAlign: "center" },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: "#6f737c", textAlign: "center" },
  footer: { marginTop: 24, alignItems: "center" },
});

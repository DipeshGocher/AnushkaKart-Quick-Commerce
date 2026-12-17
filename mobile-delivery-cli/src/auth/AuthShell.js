import { View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { Image } from "../components/Img";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSettings } from "../settings/SettingsContext";
import { colors, fonts } from "../theme";

// The login card of the web delivery app (components/ui/sign-in-card-2.jsx): logo, title, subtitle, form, footer.
export default function AuthShell({ title, subtitle, footer, children }) {
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const logo = settings?.logoUrl ? { uri: settings.logoUrl } : require("../../assets/icon.png");
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.head}>
          <Image source={logo} style={styles.logo} contentFit="contain" />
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
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24 },
  head: { alignItems: "center", marginBottom: 24 },
  logo: { height: 44, width: 120, marginBottom: 24 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: "#171923", marginBottom: 6, textAlign: "center" },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: "#6f737c", textAlign: "center" },
  footer: { marginTop: 24, alignItems: "center", gap: 12 },
});

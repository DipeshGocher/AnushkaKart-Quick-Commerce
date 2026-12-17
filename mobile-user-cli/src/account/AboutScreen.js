import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AccountHeader from "./AccountHeader";
import { useSettings } from "../settings/SettingsContext";
import { fonts } from "../theme";

// Port of customer/pages/AboutPage.jsx (public page).
export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const appName = settings?.appName || "App";
  const values = [
    ["Customer First:", "Your satisfaction is our top priority."],
    ["Quality Assurance:", "We deliver only the freshest and best products."],
    ["Speed with Safety:", "Fast delivery without compromising on safety standards."],
  ];
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AccountHeader title="About Us" fallback="/" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110, gap: 16 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { alignItems: "center", padding: 24 }]}>
          <View style={styles.heroIcon}><Text style={{ fontSize: 24 }}>🛍️</Text></View>
          <Text style={styles.heroName}>{appName}</Text>
          <Text style={styles.heroText}>Delivering happiness to your doorstep in minutes.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <View style={styles.orangeIcon}><Text style={{ fontSize: 18 }}>🚚</Text></View>
            <Text style={styles.cardTitle}>Our Mission</Text>
          </View>
          <Text style={styles.body}>
            To revolutionize quick commerce by providing the fastest, most reliable delivery of daily essentials, ensuring quality and convenience for every household.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <View style={styles.orangeIcon}><Text style={{ fontSize: 18 }}>❤️</Text></View>
            <Text style={styles.cardTitle}>Our Values</Text>
          </View>
          <View style={{ gap: 12 }}>
            {values.map(([b, rest]) => (
              <View key={b} style={{ flexDirection: "row", gap: 8 }}>
                <View style={styles.dot} />
                <Text style={[styles.body, { flex: 1 }]}>
                  <Text style={{ fontFamily: fonts.bold }}>{b}</Text> {rest}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <Text style={styles.copy}>© {new Date().getFullYear()} {appName}. All rights reserved.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 20, borderWidth: 1, borderColor: "#F1F5F9" },
  heroIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(245,245,255,0.8)", borderWidth: 1, borderColor: "#EEEEFF", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  heroName: { fontFamily: fonts.extrabold, fontSize: 20, color: "#0F172A", marginBottom: 4, letterSpacing: -0.3 },
  heroText: { fontFamily: fonts.medium, fontSize: 14, color: "#475569", textAlign: "center", maxWidth: 320 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 12 },
  orangeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,247,237,0.8)", borderWidth: 1, borderColor: "#FFEDD5", alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1E293B" },
  body: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 22, color: "#475569" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#6666FF", marginTop: 8 },
  copy: { textAlign: "center", fontFamily: fonts.semibold, fontSize: 12, color: "#94A3B8", paddingTop: 8 },
});

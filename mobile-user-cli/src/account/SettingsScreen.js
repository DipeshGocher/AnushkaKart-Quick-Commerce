import { View, Text, ScrollView, StyleSheet } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, Lock, User, Globe, ChevronRight, ToggleRight, LogOut } from "lucide-react-native";
import { fonts } from "../theme";

// Port of customer/pages/SettingsPage.jsx. On the web this page is static: the rows and the toggle do nothing,
// and nothing links to it. It is ported as it is (same look), without inventing new behaviour.
function SettingItem({ icon: Icon, label, value, hasToggle, last }) {
  return (
    <View style={[styles.item, !last && styles.itemLine]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <View style={styles.itemIcon}><Icon size={20} color="#64748B" /></View>
        <Text style={styles.itemLabel}>{label}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {!!value && <Text style={styles.value}>{value}</Text>}
        {hasToggle ? <ToggleRight size={32} color="#6666FF" /> : <ChevronRight size={20} color="#CBD5E1" />}
      </View>
    </View>
  );
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={["#6666FF", "#149D29"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { paddingTop: insets.top + 40 }]}>
          <Text style={styles.heroTitle}>Settings</Text>
          <Text style={styles.heroSub}>Configure your app preferences</Text>
        </LinearGradient>

        <View style={{ paddingHorizontal: 16, marginTop: -40, gap: 24 }}>
          <View style={styles.card}>
            <View style={styles.cardHead}><Text style={styles.cardHeadText}>General</Text></View>
            <SettingItem icon={Bell} label="Notifications" hasToggle />
            <SettingItem icon={Globe} label="Language" value="English" last />
          </View>
          <View style={styles.card}>
            <View style={styles.cardHead}><Text style={styles.cardHeadText}>Security</Text></View>
            <SettingItem icon={Lock} label="Change Password" />
            <SettingItem icon={User} label="Privacy Settings" last />
          </View>
          <View style={[styles.card, { padding: 16 }]}>
            <View style={styles.danger}>
              <LogOut size={20} color="#DC2626" />
              <Text style={styles.dangerText}>Delete Account</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  hero: { paddingHorizontal: 20, paddingBottom: 80, borderBottomLeftRadius: 40, borderBottomRightRadius: 40 },
  heroTitle: { fontFamily: fonts.black, fontSize: 30, color: "#fff", letterSpacing: -0.5 },
  heroSub: { fontFamily: fonts.medium, fontSize: 14, color: "#F5F5FF", marginTop: 4 },
  card: { backgroundColor: "#fff", borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: "#F1F5F9", elevation: 2, shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } },
  cardHead: { paddingHorizontal: 24, paddingVertical: 16, backgroundColor: "rgba(248,250,252,0.5)", borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  cardHeadText: { fontFamily: fonts.bold, fontSize: 12, color: "#94A3B8", textTransform: "uppercase", letterSpacing: 0.8 },
  item: { paddingHorizontal: 24, paddingVertical: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  itemLine: { borderBottomWidth: 1, borderBottomColor: "#F8FAFC" },
  itemIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F1F5F9", alignItems: "center", justifyContent: "center" },
  itemLabel: { fontFamily: fonts.bold, fontSize: 16, color: "#1E293B" },
  value: { fontFamily: fonts.medium, fontSize: 14, color: "#94A3B8" },
  danger: { paddingVertical: 16, backgroundColor: "#FEF2F2", borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  dangerText: { fontFamily: fonts.bold, fontSize: 16, color: "#DC2626" },
});

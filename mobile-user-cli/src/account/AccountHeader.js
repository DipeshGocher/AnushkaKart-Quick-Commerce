import { View, Text, Pressable, StyleSheet } from "react-native";
import { useRouter } from "../navigation/router";
import { ChevronLeft } from "lucide-react-native";
import { fonts } from "../theme";

// The white sticky header the account pages share on the web (back circle + title).
export default function AccountHeader({ title, subtitle, fallback = "/profile" }) {
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(fallback));
  return (
    <View style={styles.header}>
      <Pressable onPress={goBack} hitSlop={6} style={styles.back} accessibilityLabel="Back">
        <ChevronLeft size={22} color="#1E293B" />
      </Pressable>
      <View>
        <Text style={styles.title}>{title}</Text>
        {!!subtitle && <Text style={styles.sub}>{subtitle}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: "#F1F5F9",
  },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20, marginLeft: -4 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: "#0F172A", letterSpacing: -0.3 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: "#64748B" },
});

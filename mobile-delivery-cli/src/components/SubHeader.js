import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft } from "lucide-react-native";
import { colors, fonts } from "../theme";

// The white bar with a back arrow and a title used by the profile sub-pages (web: the sticky white header).
export default function SubHeader({ title, right }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingTop: Math.max(12, insets.top + 4) }]}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))} style={s.back} accessibilityRole="button" accessibilityLabel="Go Back" hitSlop={6}>
        <ArrowLeft size={20} color={colors.slate600} />
      </Pressable>
      <Text style={s.title} numberOfLines={1}>{title}</Text>
      {right ? <View style={{ marginLeft: "auto" }}>{right}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#F3F4F6", elevation: 2 },
  back: { padding: 8, borderRadius: 999, marginRight: 8 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: "#111827", flexShrink: 1 },
});

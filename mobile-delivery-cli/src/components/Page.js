import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, headerGradient } from "../theme";
import { BOTTOM_NAV_HEIGHT } from "../panel/BottomNav";

// Gradient header strip (web: the sticky header with the purple-to-white gradient). Put it above the page body.
export function GradientHeader({ children, style }) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient {...headerGradient} style={[s.header, { paddingTop: Math.max(16, insets.top + 8) }, style]}>
      {children}
    </LinearGradient>
  );
}

// A delivery page: optional gradient header (fixed on top), a scrolling body with room for the floating bottom bar,
// pull to refresh, and the keyboard never hides a focused field.
export default function Page({ header, children, onRefresh, refreshing, noNavPadding, bg = colors.page, contentStyle, scrollRef, footer }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {header}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[{ paddingBottom: (noNavPadding ? 24 : BOTTOM_NAV_HEIGHT + 40) + insets.bottom }, contentStyle]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[colors.primary]} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "rgba(102,102,255,0.2)" },
});

import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts } from "../theme";
import { BOTTOM_NAV_HEIGHT } from "../panel/Shell";

// Scrolling page body of the seller panel: padding like the web <main>, room for the floating bottom nav,
// pull to refresh, and the keyboard never hides a focused field.
export default function Page({ children, onRefresh, refreshing, title, subtitle, right, contentStyle, scrollRef, noNavPadding }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, backgroundColor: colors.page }}
      contentContainerStyle={[{ padding: 16, paddingBottom: (noNavPadding ? 24 : BOTTOM_NAV_HEIGHT + 40) + insets.bottom, gap: 16 }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[colors.primary]} /> : undefined}
    >
      {title ? (
        <View style={s.head}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{title}</Text>
            {subtitle ? <Text style={s.sub}>{subtitle}</Text> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { fontFamily: fonts.black, fontSize: 20, color: colors.slate900 },
  sub: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, marginTop: 2 },
});

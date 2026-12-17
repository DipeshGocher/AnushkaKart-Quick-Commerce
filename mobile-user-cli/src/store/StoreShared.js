import { View, Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { ArrowLeft, ShoppingCart, ChevronDown } from "lucide-react-native";
import { fonts } from "../theme";

// Pieces shared by the seller store and the brand store pages (same header, same "View more" button).
export function StoreHeader({ title, subtitle, cartCount, onBack, onCart, right }) {
  return (
    <View style={styles.header}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
        <Pressable onPress={onBack} hitSlop={8} style={{ padding: 4, marginLeft: -4 }} accessibilityLabel="Back">
          <ArrowLeft size={20} color="#334155" />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {right}
        <Pressable onPress={onCart} style={{ padding: 8 }} accessibilityLabel="Cart">
          <ShoppingCart size={19} color="#334155" />
          {cartCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{cartCount > 99 ? "99+" : cartCount}</Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

export function ViewMore({ loading, onPress }) {
  return (
    <View style={{ paddingVertical: 24, paddingHorizontal: 8, alignItems: "center" }}>
      <Pressable onPress={() => !loading && onPress()} disabled={loading} style={[styles.more, loading && { opacity: 0.7 }]}>
        {loading ? (
          <>
            <ActivityIndicator size="small" color="#0F172A" />
            <Text style={styles.moreText}>Loading more products...</Text>
          </>
        ) : (
          <>
            <Text style={styles.moreText}>View more</Text>
            <ChevronDown size={16} color="#0F172A" />
          </>
        )}
      </Pressable>
    </View>
  );
}

export const storeStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F3F6" },
  identity: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "rgba(226,232,240,0.8)", marginBottom: 8 },
  productsBox: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 12, borderTopRightRadius: 12, borderTopWidth: 1, borderColor: "rgba(226,232,240,0.8)", padding: 12 },
  skel: { backgroundColor: "#F1F5F9", borderRadius: 12, aspectRatio: 0.7 },
  empty: { alignItems: "center", paddingVertical: 64, paddingHorizontal: 16 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#F1F5F9", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontSize: 14, fontFamily: fonts.bold, color: "#1E293B" },
  emptyText: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B", marginTop: 4, textAlign: "center", maxWidth: 280 },
});

const styles = StyleSheet.create({
  header: { backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "rgba(226,232,240,0.8)", paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, elevation: 2 },
  headerTitle: { fontSize: 14, fontFamily: fonts.bold, color: "#0F172A" },
  badge: { position: "absolute", top: 4, right: 4, backgroundColor: "#FF3E6C", minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 9 },
  more: { width: "100%", maxWidth: 384, paddingVertical: 10, paddingHorizontal: 24, backgroundColor: "#FFC200", borderRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  moreText: { fontSize: 12, fontFamily: fonts.bold, color: "#0F172A" },
});

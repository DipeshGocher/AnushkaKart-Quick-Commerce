import { useEffect, useCallback } from "react";
import { View, Text, Pressable, FlatList, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../components/Img";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, Heart, Trash2, ArrowRight } from "lucide-react-native";
import { useWishlist } from "../cart/WishlistContext";
import ProductCard from "../components/ProductCard";
import { isRefurbishedItem } from "../utils/productUtils";
import { fonts } from "../theme";

// Port of customer/pages/WishlistPage.jsx (login required: wrap with RequireAuth in the route file).
export default function WishlistScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { wishlist, clearWishlist, fetchFullWishlist, isFullDataFetched, loading } = useWishlist();
  const items = (wishlist || []).filter((p) => p && !isRefurbishedItem(p));

  useEffect(() => {
    if (!isFullDataFetched) fetchFullWishlist();
  }, [isFullDataFetched]); // eslint-disable-line react-hooks/exhaustive-deps

  const cardWidth = (width - 24 - 12) / 2;
  // White bordered card on the grey page (the web card sits on the same grey page); width is fixed so the 2 columns line up.
  const renderItem = useCallback(({ item }) => <ProductCard product={item} style={[styles.wishCard, { width: cardWidth }]} />, [cardWidth]);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const showSkeleton = loading && !isFullDataFetched;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable onPress={goBack} hitSlop={6} style={styles.back} accessibilityLabel="Back">
            <ChevronLeft size={22} color="#1E293B" />
          </Pressable>
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Heart size={20} color="#F43F5E" fill="#F43F5E" />
              <Text style={styles.title}>My Wishlist</Text>
            </View>
            {!showSkeleton && (
              <Text style={styles.sub}>
                {items.length} {items.length === 1 ? "item" : "items"} saved
              </Text>
            )}
          </View>
        </View>
        {items.length > 0 && !showSkeleton && (
          <Pressable onPress={clearWishlist} style={styles.clear}>
            <Trash2 size={14} color="#64748B" />
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        )}
      </View>

      {showSkeleton ? (
        <View style={styles.skelGrid}>
          {Array.from({ length: 6 }).map((_, i) => (
            <View key={i} style={[styles.skelCard, { width: cardWidth }]}>
              <View style={{ height: 144, backgroundColor: "#E2E8F0", borderRadius: 12 }} />
              <View style={{ height: 14, backgroundColor: "#E2E8F0", borderRadius: 4, width: "80%", marginTop: 12 }} />
              <View style={{ height: 12, backgroundColor: "#E2E8F0", borderRadius: 4, width: "50%", marginTop: 10 }} />
            </View>
          ))}
        </View>
      ) : items.length > 0 ? (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.id || item._id)}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={{ gap: 12, paddingHorizontal: 12, marginBottom: 12 }}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 24 }}
          initialNumToRender={6}
          windowSize={7}
        />
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.emptyWrap} showsVerticalScrollIndicator={false}>
          <View style={styles.emptyCard}>
            <Image source={require("../../assets/empty-wishlist-box.jpg")} style={{ width: 176, height: 176, marginBottom: 16 }} contentFit="contain" />
            <Text style={styles.emptyTitle}>Your Wishlist is Empty</Text>
            <Text style={styles.emptyText}>Start saving your favorite daily essentials, snacks and groceries to easily find them anytime.</Text>
            <Pressable onPress={() => router.push("/categories")} style={styles.cta}>
              <Text style={styles.ctaText}>Explore Grocery Items</Text>
              <ArrowRight size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  header: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "rgba(226,232,240,0.8)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -4 },
  title: { fontSize: 18, fontFamily: fonts.bold, color: "#0F172A" },
  sub: { fontSize: 12, fontFamily: fonts.semibold, color: "#64748B" },
  clear: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  clearText: { fontSize: 12, fontFamily: fonts.bold, color: "#64748B" },
  wishCard: { padding: 8, paddingBottom: 12, borderRadius: 16, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF" },
  skelGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, padding: 16 },
  skelCard: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
  // flexGrow (not flex:1): centred while the card fits, scrolls instead of being pushed under the bottom bar when it does not.
  emptyWrap: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 12, paddingVertical: 24 },
  emptyCard: { width: "100%", maxWidth: 420, padding: 28, backgroundColor: "#FFFFFF", borderRadius: 24, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", alignItems: "center" },
  emptyTitle: { fontSize: 20, fontFamily: fonts.extrabold, color: "#1E293B", marginBottom: 6 },
  emptyText: { fontSize: 12, fontFamily: fonts.semibold, color: "#64748B", textAlign: "center", lineHeight: 19, marginBottom: 24, maxWidth: 280 },
  cta: { width: "100%", paddingVertical: 14, borderRadius: 16, backgroundColor: "#6666FF", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  ctaText: { fontSize: 14, fontFamily: fonts.extrabold, color: "#FFFFFF" },
});

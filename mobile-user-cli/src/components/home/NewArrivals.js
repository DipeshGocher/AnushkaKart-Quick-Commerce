import { useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, useWindowDimensions } from "react-native";
import ProductCard from "../ProductCard";
import { customerApi } from "../../api/customerApi";
import { extractItems } from "../../utils/productUtils";
import { fonts } from "../../theme";
import useLiveRefresh from "../../live/useLiveRefresh";
import { onLiveClear } from "../../live/live";

const caches = new Map(); // "all" or the header id -> { list, time }
const FRESH_MS = 20000; // a saved list older than this is read again (a deleted / edited product must not linger)
export const resetNewArrivalsMemo = () => caches.clear();
onLiveClear(resetNewArrivalsMemo);

async function readNewArrivals({ headerId, latitude, longitude }) {
  const params = { newArrivals: "true", sort: "newest", conditionType: "all", limit: 30, page: 1 };
  if (headerId) params.headerId = headerId;
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    params.lat = latitude;
    params.lng = longitude;
  }
  const res = await customerApi.getProducts(params);
  return extractItems(res)
    .slice(0, 30)
    .map((p) => ({
      ...p,
      id: p._id || p.id,
      image: p.mainImage || p.variants?.[0]?.images?.[0] || p.image || "",
      price: Number(p.salePrice || p.price) || 0,
      originalPrice: Number(p.price || p.variants?.[0]?.price) || 0,
      rating: Number(p.rating) > 0 ? Number(p.rating) : 5.0,
    }));
}

export default function NewArrivals({ latitude, longitude, headerId = "" }) {
  const { width: screenW } = useWindowDimensions();
  const cacheKey = String(headerId || "all");
  const [products, setProducts] = useState(() => caches.get(cacheKey)?.list || []);
  const [loading, setLoading] = useState(() => !(caches.get(cacheKey)?.list || []).length);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const memo = caches.get(cacheKey);
    if (memo && memo.list.length > 0) {
      setProducts(memo.list);
      if (Date.now() - memo.time < FRESH_MS) {
        setLoading(false);
        return undefined;
      }
    } else {
      setProducts([]);
    }
    (async () => {
      if (!memo || memo.list.length === 0) setLoading(true);
      try {
        const formatted = await readNewArrivals({ headerId, latitude, longitude });
        if (cancelled) return;
        caches.set(cacheKey, { list: formatted, time: Date.now() });
        setProducts(formatted);
        if (formatted.length === 0 && retry < 2) setTimeout(() => !cancelled && setRetry((n) => n + 1), 3000);
      } catch {
        if (!cancelled) {
          setProducts([]);
          if (retry < 2) setTimeout(() => !cancelled && setRetry((n) => n + 1), 3000);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, retry, headerId, cacheKey]);

  // quiet reload: the shown list stays until the new one is here
  useLiveRefresh(() => {
    readNewArrivals({ headerId, latitude, longitude })
      .then((list) => {
        caches.set(cacheKey, { list, time: Date.now() });
        setProducts(list);
      })
      .catch(() => {});
  });

  const cardW = Math.round((screenW - 32 - 12) / 2.15);

  if (loading && products.length === 0) {
    return (
      <View style={styles.section}>
        <View style={styles.head}>
          <View style={{ height: 22, width: 144, backgroundColor: "#F1F5F9", borderRadius: 6 }} />
        </View>
        <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16 }}>
          {[1, 2].map((i) => (
            <View key={i} style={{ width: cardW, height: 250, backgroundColor: "#F1F5F9", borderRadius: 12 }} />
          ))}
        </View>
      </View>
    );
  }
  if (products.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.title}>New Arrivals</Text>
      </View>
      <FlatList
        data={products}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p, i) => String(p.id || p._id || i)}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 6 }}
        initialNumToRender={3}
        windowSize={5}
        renderItem={({ item }) => <ProductCard product={item} style={{ width: cardW }} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 18 },
  head: { paddingHorizontal: 16, marginBottom: 10 },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: "#0F172A", letterSpacing: -0.3 },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: "#334155", marginTop: 2 },
});

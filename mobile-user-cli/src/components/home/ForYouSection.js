import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, ActivityIndicator, StyleSheet } from "react-native";
import { Image } from "../Img";
import { customerApi } from "../../api/customerApi";
import ProductCard from "../ProductCard";
import CategoryIcon from "../CategoryIcon";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { colors, fonts } from "../../theme";
import useLiveRefresh from "../../live/useLiveRefresh";
import { onLiveClear } from "../../live/live";
import { keepOrder, reloadPages } from "../../live/pages";

// "For You" tabs + endless product grid (web components/home/ForYouProductsSection.jsx).
const forYouIcon = require("../../../assets/for_you_flipkart_icon.png");
const CACHE_TTL = 30000; // a saved page older than this is loaded again (a deleted / edited product must not linger)
const cache = new Map();
export const resetForYouMemo = () => cache.clear();
onLiveClear(resetForYouMemo);
const cacheKey = (tabId, lat, lng, scope = "") => {
  const la = Number(lat);
  const lo = Number(lng);
  return `${scope ? `${scope}|` : ""}${tabId}:${Number.isFinite(la) && Number.isFinite(lo) ? `${la.toFixed(5)}:${lo.toFixed(5)}` : "no-loc"}`;
};
const shuffle = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
const truncateName = (name, max = 12) => {
  if (!name || typeof name !== "string") return "";
  const t = name.trim();
  if (t.length > max) {
    const limit = t.toLowerCase().startsWith("home appli") ? 10 : max - 1;
    return `${t.slice(0, limit).trimEnd()}...`;
  }
  return t;
};

// loadMoreSignal: the Home screen raises this number when the customer scrolls near the end of the page.
// scopeHeaderId (header category page): "headers" are then the main categories of that header; the first tab (allLabel)
// shows every product of the header, the other tabs the products of one main category.
export default function ForYouSection({ headers, latitude, longitude, loadMoreSignal, scopeHeaderId = "", allLabel = "For You" }) {
  const [activeTab, setActiveTab] = useState("for_you");
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const state = useRef({ page: 1, hasMore: true, busy: false, seen: new Set(), tab: "for_you" });

  const headerList = (headers || [])
    .filter((c) => scopeHeaderId || ((c.type === "header" || !c.type) && String(c.slug || "").toLowerCase() !== "all" && String(c.name || "").toLowerCase() !== "all" && c.id !== "all" && c._id !== "all"))
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  // the active tab was deleted: back to "For You"
  useEffect(() => {
    if (activeTab !== "for_you" && headerList.length > 0 && !headerList.some((c) => String(c._id || c.id) === activeTab)) setActiveTab("for_you");
  }, [headerList, activeTab]);

  const readPage = useCallback(
    async (pageNum, tabId) => {
      const params = { page: pageNum, limit: 20, allProducts: "true" };
      if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
        params.lat = latitude;
        params.lng = longitude;
      }
      if (scopeHeaderId) {
        params.headerId = scopeHeaderId;
        if (tabId !== "for_you") params.categoryId = tabId;
      } else if (tabId !== "for_you") params.headerId = tabId;
      const res = await customerApi.getProducts(params);
      const data = res.data?.result || res.data || {};
      const items = data.items || data.results || (Array.isArray(data) ? data : []);
      return { items, pages: Number(data.totalPages) || 1 };
    },
    [latitude, longitude, scopeHeaderId],
  );

  const fetchPage = useCallback(
    async (pageNum, initial, tabId) => {
      const s = state.current;
      if (s.busy) return;
      s.busy = true;
      const key = cacheKey(tabId, latitude, longitude, scopeHeaderId);
      if (initial) setLoading(true);
      else setLoadingMore(true);
      try {
        const { items: newItems, pages } = await readPage(pageNum, tabId);
        if (s.tab !== tabId) return; // the customer moved to another tab meanwhile
        const unique = [];
        newItems.forEach((item) => {
          const id = String(item._id || item.id);
          if (id && !s.seen.has(id)) {
            s.seen.add(id);
            unique.push(item);
          }
        });
        const processed = tabId === "for_you" && initial && !scopeHeaderId ? shuffle(unique) : unique;
        s.hasMore = pageNum < pages && newItems.length > 0;
        s.page = pageNum;
        setProducts((prev) => {
          const updated = initial ? processed : [...prev, ...processed];
          cache.set(key, { products: updated, page: pageNum, hasMore: s.hasMore, seen: Array.from(s.seen), timestamp: Date.now() });
          return updated;
        });
      } catch {
        s.hasMore = false;
      } finally {
        s.busy = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [latitude, longitude, scopeHeaderId, readPage],
  );

  // quiet reload: every page on screen is read again; the grid keeps its order and the reader stays put
  useLiveRefresh(async () => {
    const s = state.current;
    if (s.busy) return;
    s.busy = true;
    const tabId = s.tab;
    const fresh = await reloadPages((pageNum) => readPage(pageNum, tabId), s.page);
    s.busy = false;
    if (!fresh || s.tab !== tabId) return;
    s.seen = new Set(fresh.items.map((item) => String(item._id || item.id)));
    s.hasMore = s.page < fresh.last.pages && fresh.last.items.length > 0;
    setProducts((prev) => {
      const next = tabId === "for_you" && !scopeHeaderId ? keepOrder(prev, fresh.items) : fresh.items;
      cache.set(cacheKey(tabId, latitude, longitude, scopeHeaderId), { products: next, page: s.page, hasMore: s.hasMore, seen: Array.from(s.seen), timestamp: Date.now() });
      return next;
    });
  });

  // tab / location changed: use the saved page when it is fresh, else load page 1
  useEffect(() => {
    const s = state.current;
    s.tab = activeTab;
    s.busy = false;
    const cached = cache.get(cacheKey(activeTab, latitude, longitude, scopeHeaderId));
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      s.seen = new Set(cached.seen);
      s.page = cached.page;
      s.hasMore = cached.hasMore;
      setProducts(cached.products);
      setLoading(false);
    } else {
      s.seen = new Set();
      s.page = 1;
      s.hasMore = true;
      setProducts([]);
      fetchPage(1, true, activeTab);
    }
  }, [activeTab, latitude, longitude, fetchPage, scopeHeaderId]);

  // near the end of the page: next page
  useEffect(() => {
    const s = state.current;
    if (!loadMoreSignal || !s.hasMore || s.busy) return;
    fetchPage(s.page + 1, false, s.tab);
  }, [loadMoreSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderTab = (id, label, iconEl) => {
    const active = activeTab === id;
    return (
      <Pressable key={id} onPress={() => setActiveTab(id)} style={styles.tab}>
        <View style={styles.tabIconBox}>{iconEl(active)}</View>
        <Text style={[styles.tabLabel, active ? { fontFamily: fonts.bold, color: "#1f2937" } : { fontFamily: fonts.medium, color: "#64748B" }]}>{label}</Text>
        <View style={[styles.tabBar, active && { backgroundColor: "#2874f0" }]} />
      </Pressable>
    );
  };

  const rows = [];
  for (let i = 0; i < products.length; i += 2) rows.push(products.slice(i, i + 2));

  return (
    <View style={{ width: "100%", marginTop: 8, marginBottom: 16 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 16 }}>
        {renderTab("for_you", allLabel, (active) => (
          <Image source={forYouIcon} style={[{ width: "100%", height: "100%" }, active ? { transform: [{ scale: 1.05 }] } : { opacity: 0.9 }]} contentFit="contain" />
        ))}
        {headerList.map((cat) => {
          const catId = String(cat._id || cat.id);
          return renderTab(catId, truncateName(cat.name, 12), (active) => (
            <View style={[styles.pill, active ? styles.pillActive : styles.pillIdle]}>
              {cat.iconImage || (cat.image && !String(cat.image).includes("placeholder")) ? (
                <Image source={{ uri: applyCloudinaryTransform(cat.iconImage || cat.image, IMAGE_PRESETS.ICON) }} style={{ width: 34, height: 34 }} contentFit="contain" />
              ) : (
                <CategoryIcon iconId={cat.iconId} size={28} color="#334155" />
              )}
            </View>
          ));
        })}
      </ScrollView>
      <View style={{ height: 1, backgroundColor: "rgba(226,232,240,0.9)", marginTop: -1, marginBottom: 16 }} />

      {loading && products.length === 0 && (
        <View style={styles.grid}>
          {[...Array(6)].map((_, i) => (
            <View key={i} style={styles.cell}>
              <View style={{ width: "100%", aspectRatio: 0.88, borderRadius: 12, backgroundColor: "#F0F0F0", marginBottom: 10 }} />
              <View style={{ height: 16, width: "75%", backgroundColor: "#F1F5F9", borderRadius: 4, marginBottom: 8 }} />
              <View style={{ height: 20, width: "50%", backgroundColor: "#F1F5F9", borderRadius: 4 }} />
            </View>
          ))}
        </View>
      )}

      {!loading && products.length === 0 && (
        <View style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: 16 }}>
          <Text style={{ fontSize: 14, fontFamily: fonts.semibold, color: "#334155" }}>No products found in this category</Text>
          <Text style={{ fontSize: 12, fontFamily: fonts.regular, color: "#94A3B8", marginTop: 4 }}>Check back soon for new arrivals!</Text>
        </View>
      )}

      {products.length > 0 && (
        <View style={{ paddingHorizontal: 14, rowGap: 16 }}>
          {rows.map((row, i) => (
            <View key={i} style={{ flexDirection: "row", columnGap: 12 }}>
              {row.map((item) => (
                <ProductCard key={item._id || item.id} product={item} style={{ flex: 1 }} />
              ))}
              {row.length === 1 && <View style={{ flex: 1 }} />}
            </View>
          ))}
        </View>
      )}

      <View style={{ height: 24, alignItems: "center", justifyContent: "center", marginVertical: 12 }}>
        {loadingMore && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ fontSize: 12, fontFamily: fonts.medium, color: "#9CA3AF" }}>Loading more products...</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tab: { alignItems: "center", paddingTop: 4 },
  tabIconBox: { width: 64, height: 50, alignItems: "center", justifyContent: "center" },
  tabLabel: { fontSize: 12, letterSpacing: -0.2, marginTop: 4 },
  tabBar: { width: 60, height: 3.5, borderTopLeftRadius: 3, borderTopRightRadius: 3, marginTop: 8, backgroundColor: "transparent" },
  pill: { width: 58, height: 44, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, overflow: "hidden" },
  pillActive: { backgroundColor: "#fff", borderWidth: 2, borderColor: "#2874f0" },
  pillIdle: { backgroundColor: "#F8F9FA", borderColor: "rgba(226,232,240,0.9)" },
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 14, columnGap: 12, rowGap: 16 },
  cell: { width: "47%" },
});

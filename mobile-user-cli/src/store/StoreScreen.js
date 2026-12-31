import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet, FlatList } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, Store, CheckCircle2, MapPin, PackageX, X } from "lucide-react-native";
import client from "../api/client";
import { useCart } from "../cart/CartContext";
import ProductCard from "../components/ProductCard";
import { StoreHeader, ViewMore, storeStyles as s } from "./StoreShared";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { reloadPages } from "../live/pages";

// Port of customer/pages/StorePage.jsx: /store/<seller slug or id> - seller identity, up to 3 banners, products.
const PAGE_LIMIT = 30;

export default function StoreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id: rawParam } = useLocalSearchParams();
  const rawIdentifier = rawParam ? String(rawParam) : "";
  const { cartCount } = useCart();
  const [seller, setSeller] = useState(null);
  const [loadingSeller, setLoadingSeller] = useState(true);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [bannerRatios, setBannerRatios] = useState({}); // each store banner is shown whole in its own shape

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoadingSeller(true);
      try {
        const res = await client.get(`/seller/store/${encodeURIComponent(rawIdentifier || "default")}`);
        const data = res.data?.result || res.data?.data || res.data || null;
        if (alive) setSeller(data);
      } catch {
        // the page shows "Seller Store" with no products
      } finally {
        if (alive) setLoadingSeller(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [rawIdentifier]);

  // quiet reload: the shop's details and every product page on screen
  useLiveRefresh(async () => {
    client
      .get(`/seller/store/${encodeURIComponent(rawIdentifier || "default")}`)
      .then((res) => setSeller(res.data?.result || res.data?.data || res.data || null))
      .catch(() => {});
    if (!resolvedSellerId || loadingProducts || loadingMore) return;
    const fresh = await reloadPages(async (pageNo) => {
      const res = await client.get("/products", { params: { sellerId: resolvedSellerId, page: pageNo, limit: PAGE_LIMIT, sort: "newest" } });
      const data = res.data?.result || res.data?.data || res.data || {};
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.products) ? data.products : Array.isArray(data) ? data : [];
      return { items, total: data.total ?? data.pagination?.total ?? items.length };
    }, page);
    if (!fresh) return;
    setProducts(fresh.items);
    setTotal(fresh.last.total);
  });

  const resolvedSellerId = useMemo(() => seller?._id || (/^[0-9a-fA-F]{24}$/.test(rawIdentifier) ? rawIdentifier : null), [seller, rawIdentifier]);

  const fetchProducts = useCallback(
    async (pageNum = 1, append = false) => {
      if (!resolvedSellerId) {
        setLoadingProducts(false);
        return;
      }
      if (append) setLoadingMore(true);
      else setLoadingProducts(true);
      try {
        const res = await client.get("/products", { params: { sellerId: resolvedSellerId, page: pageNum, limit: PAGE_LIMIT, sort: "newest" } });
        const data = res.data?.result || res.data?.data || res.data || {};
        const items = Array.isArray(data.items) ? data.items : Array.isArray(data.products) ? data.products : Array.isArray(data) ? data : [];
        setProducts((prev) => (append ? [...prev, ...items] : items));
        setTotal(data.total ?? data.pagination?.total ?? items.length);
        setPage(pageNum);
      } catch {
        // keep what is shown
      } finally {
        setLoadingProducts(false);
        setLoadingMore(false);
      }
    },
    [resolvedSellerId],
  );

  useEffect(() => {
    if (resolvedSellerId) fetchProducts(1, false);
    else if (!loadingSeller) setLoadingProducts(false);
  }, [resolvedSellerId, loadingSeller, fetchProducts]);

  const banners = useMemo(() => (Array.isArray(seller?.storeBanners) ? seller.storeBanners.filter((b) => b && b.imageUrl && String(b.imageUrl).trim()) : []), [seller]);

  useEffect(() => {
    if (banners.length <= 1) return undefined;
    const t = setInterval(() => setActiveBannerIdx((p) => (p + 1) % banners.length), 4500);
    return () => clearInterval(t);
  }, [banners.length]);

  const displayed = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return products;
    return products.filter((p) => p.name?.toLowerCase().includes(q) || p.brand?.toLowerCase().includes(q) || p.categoryName?.toLowerCase().includes(q));
  }, [products, searchQuery]);

  const hasMore = products.length < total;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const openBanner = (banner) => {
    const link = String(banner?.linkUrl || "").trim();
    if (!link) return;
    if (/^https?:\/\//i.test(link)) {
      try {
        const u = new URL(link);
        router.push(u.pathname + u.search);
      } catch {
        // ignore a broken link
      }
    } else router.push(link.startsWith("/") ? link : `/${link}`);
  };

  const bannerView = (banner, idx) => (
    <Pressable key={idx} onPress={() => openBanner(banner)} disabled={!banner.linkUrl} style={StyleSheet.absoluteFill}>
      <Image
        source={{ uri: banner.imageUrl }}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        onLoad={(e) => {
          const w = e?.source?.width;
          const h = e?.source?.height;
          if (w && h) setBannerRatios((r) => (r[idx] === w / h ? r : { ...r, [idx]: w / h }));
        }}
      />
    </Pressable>
  );

  const header = (
    <View>
      <View style={s.identity}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={styles.avatar}>
            {seller?.shopName ? <Text style={styles.avatarText}>{seller.shopName[0].toUpperCase()}</Text> : <Store size={22} color="#FFFFFF" />}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={styles.shop} numberOfLines={1}>
                {seller?.shopName || (loadingSeller ? "Loading..." : "Seller Store")}
              </Text>
              {seller?.isVerified && (
                <View style={styles.verified}>
                  <CheckCircle2 size={11} color="#047857" />
                  <Text style={styles.verifiedText}>Verified Seller</Text>
                </View>
              )}
            </View>
            <Text style={styles.sub} numberOfLines={1}>
              {seller?.category ? `${seller.category} • ` : ""}Official Seller on Anushka Connect
            </Text>
          </View>
        </View>
      </View>

      {banners.length > 0 && (
        <View style={{ marginBottom: 8, paddingHorizontal: 8 }}>
          <View style={[styles.banner, { aspectRatio: bannerRatios[Math.min(activeBannerIdx, banners.length - 1)] || 2.4 }]}>
            {banners.length === 1 ? (
              bannerView(banners[0], 0)
            ) : (
              <>
                {bannerView(banners[activeBannerIdx] || banners[0], activeBannerIdx)}
                <View style={styles.dots}>
                  {banners.map((_, idx) => (
                    <Pressable key={idx} onPress={() => setActiveBannerIdx(idx)} hitSlop={6} accessibilityLabel={`Go to banner ${idx + 1}`}>
                      <View style={[styles.dot, idx === activeBannerIdx ? styles.dotOn : styles.dotOff]} />
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </View>
        </View>
      )}

      <View style={[s.productsBox, { paddingBottom: 0 }]}>
        <View style={styles.listHead}>
          <Text style={styles.listTitle} numberOfLines={1}>
            {searchQuery ? `Search results for "${searchQuery}"` : "All Products"}
          </Text>
          <Text style={styles.count}>
            {total} {total === 1 ? "Product" : "Products"}
          </Text>
        </View>
      </View>
    </View>
  );

  // one product per row: picture on the left, details on the right
  const renderItem = useCallback(({ item }) => <View style={{ paddingHorizontal: 12, backgroundColor: "#FFFFFF" }}><ProductCard product={item} layout="row" /></View>, []);

  const empty =
    loadingProducts || loadingSeller ? (
      <View style={styles.skelGrid}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <View key={i} style={[s.skel, { width: "100%", height: 120, aspectRatio: undefined }]} />
        ))}
      </View>
    ) : (
      <View style={s.empty}>
        <View style={s.emptyIcon}>
          <PackageX size={32} color="#94A3B8" />
        </View>
        <Text style={s.emptyTitle}>No products found</Text>
        <Text style={s.emptyText}>{searchQuery ? "No items match your search. Try different keywords." : "This seller hasn't added any products to their store yet."}</Text>
      </View>
    );

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StoreHeader
        title={seller?.shopName ? `${seller.shopName} Store` : loadingSeller ? "Loading Store..." : "Seller Store"}
        subtitle={
          seller?.city ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <MapPin size={10} color="#94A3B8" />
              <Text style={styles.city} numberOfLines={1}>
                {seller.city}
              </Text>
            </View>
          ) : null
        }
        cartCount={cartCount}
        onBack={goBack}
        onCart={() => router.push("/cart")}
        right={
          <Pressable onPress={() => setSearchOpen((p) => !p)} style={{ padding: 8 }} accessibilityLabel="Search Store">
            <Search size={18} color="#334155" />
          </Pressable>
        }
      />
      {searchOpen && (
        <View style={styles.searchRow}>
          <View style={{ flex: 1, justifyContent: "center" }}>
            <Search size={15} color="#94A3B8" style={{ position: "absolute", left: 12, zIndex: 1 }} />
            <TextInput
              autoFocus
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={`Search in ${seller?.shopName || "store"}...`}
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
            />
            {!!searchQuery && (
              <Pressable onPress={() => setSearchQuery("")} hitSlop={8} style={{ position: "absolute", right: 8 }}>
                <X size={12} color="#94A3B8" />
              </Pressable>
            )}
          </View>
          <Pressable
            onPress={() => {
              setSearchQuery("");
              setSearchOpen(false);
            }}
          >
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        </View>
      )}
      <FlatList
        data={loadingProducts || loadingSeller ? [] : displayed}
        keyExtractor={(item) => String(item._id || item.id)}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={hasMore && !searchQuery && !loadingProducts ? <ViewMore loading={loadingMore} onPress={() => fetchProducts(page + 1, true)} /> : null}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 24 }}
        initialNumToRender={6}
        windowSize={7}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#2563EB", alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#FFFFFF", fontSize: 18, fontFamily: fonts.bold },
  shop: { fontSize: 16, fontFamily: fonts.bold, color: "#0F172A", flexShrink: 1 },
  verified: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: "#ECFDF5", borderRadius: 4 },
  verifiedText: { fontSize: 10, fontFamily: fonts.bold, color: "#047857" },
  sub: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B", marginTop: 2 },
  city: { fontSize: 11, fontFamily: fonts.regular, color: "#64748B" },
  banner: { width: "100%", aspectRatio: 21 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "#E2E8F0" },
  dots: { position: "absolute", bottom: 8, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.3)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  dot: { height: 6, borderRadius: 3 },
  dotOn: { width: 16, backgroundColor: "#FFFFFF" },
  dotOff: { width: 6, backgroundColor: "rgba(255,255,255,0.5)" },
  listHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingHorizontal: 4, gap: 8 },
  listTitle: { fontSize: 14, fontFamily: fonts.bold, color: "#0F172A", flexShrink: 1 },
  count: { fontSize: 12, fontFamily: fonts.semibold, color: "#64748B" },
  skelGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12, backgroundColor: "#FFFFFF" },
  searchRow: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 10, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#F1F5F9", flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { height: 34, paddingLeft: 36, paddingRight: 28, fontSize: 12, fontFamily: fonts.regular, backgroundColor: "#F1F5F9", borderRadius: 8, borderWidth: 1, borderColor: "#E2E8F0", color: "#0F172A", paddingVertical: 0 },
  cancel: { fontSize: 12, fontFamily: fonts.semibold, color: "#475569", paddingHorizontal: 8, paddingVertical: 4 },
});

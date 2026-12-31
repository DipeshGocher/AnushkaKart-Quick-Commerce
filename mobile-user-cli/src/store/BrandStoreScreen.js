import { useCallback, useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Store, PackageX } from "lucide-react-native";
import client from "../api/client";
import { useCart } from "../cart/CartContext";
import ProductCard from "../components/ProductCard";
import { StoreHeader, ViewMore, storeStyles as s } from "./StoreShared";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { reloadPages } from "../live/pages";

// Port of customer/pages/BrandStorePage.jsx: /brand/<slug> - banner, logo, description, products of the brand.
const PAGE_LIMIT = 30;
const TABS = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "refurbished", label: "Refurbished" },
];

export default function BrandStoreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { slug } = useLocalSearchParams();
  const { cartCount } = useCart();
  const [brand, setBrand] = useState(null);
  const [loadingBrand, setLoadingBrand] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [tab, setTab] = useState("all");

  useEffect(() => {
    let alive = true;
    setLoadingBrand(true);
    setNotFound(false);
    client
      .get(`/brands/store/${encodeURIComponent(String(slug || ""))}`)
      .then((res) => alive && setBrand(res.data?.result || null))
      .catch(() => {
        if (alive) {
          setBrand(null);
          setNotFound(true);
        }
      })
      .finally(() => alive && setLoadingBrand(false));
    return () => {
      alive = false;
    };
  }, [slug]);

  const fetchProducts = useCallback(
    async (pageNum = 1, append = false) => {
      if (!brand?._id) return;
      if (append) setLoadingMore(true);
      else setLoadingProducts(true);
      try {
        const res = await client.get("/products", { params: { brandId: brand._id, conditionType: tab, page: pageNum, limit: PAGE_LIMIT, sort: "newest" } });
        const data = res.data?.result || {};
        const items = Array.isArray(data.items) ? data.items : Array.isArray(data.products) ? data.products : Array.isArray(data) ? data : [];
        setProducts((prev) => (append ? [...prev, ...items] : items));
        setTotal(data.total ?? data.pagination?.total ?? items.length);
        setPage(pageNum);
      } catch {
        if (!append) setProducts([]);
      } finally {
        setLoadingProducts(false);
        setLoadingMore(false);
      }
    },
    [brand?._id, tab],
  );

  useEffect(() => {
    fetchProducts(1, false);
  }, [fetchProducts]);

  // quiet reload: the brand's details and every product page on screen
  useLiveRefresh(async () => {
    client
      .get(`/brands/store/${encodeURIComponent(String(slug || ""))}`)
      .then((res) => {
        setBrand(res.data?.result || null);
        setNotFound(false);
      })
      .catch((err) => {
        if (err?.response?.status !== 404) return;
        setBrand(null);
        setNotFound(true);
      });
    if (!brand?._id || loadingProducts || loadingMore) return;
    const fresh = await reloadPages(async (pageNo) => {
      const res = await client.get("/products", { params: { brandId: brand._id, conditionType: tab, page: pageNo, limit: PAGE_LIMIT, sort: "newest" } });
      const data = res.data?.result || {};
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.products) ? data.products : Array.isArray(data) ? data : [];
      return { items, total: data.total ?? data.pagination?.total ?? items.length };
    }, page);
    if (!fresh) return;
    setProducts(fresh.items);
    setTotal(fresh.last.total);
  });

  const hasMore = products.length < total;
  const storeName = brand?.storeName || (brand ? `${brand.name} Store` : "Brand Store");
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StoreHeader title={loadingBrand ? "Loading…" : storeName} cartCount={cartCount} onBack={goBack} onCart={() => router.push("/cart")} />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {notFound ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Store size={32} color="#94A3B8" />
            </View>
            <Text style={[s.emptyTitle, { fontSize: 16 }]}>This brand store was not found</Text>
            <Text style={s.emptyText}>The link may be old, or the brand is not available now.</Text>
            <Pressable onPress={() => router.replace("/")} style={styles.homeBtn}>
              <Text style={styles.homeBtnText}>Go to home</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {!!brand?.banner && (
              <View style={{ width: "100%", aspectRatio: 21 / 9, backgroundColor: "#E2E8F0", overflow: "hidden" }}>
                <Image source={{ uri: brand.banner }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
              </View>
            )}
            <View style={s.identity}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={styles.logo}>
                  {brand?.logo ? <Image source={{ uri: brand.logo }} style={{ width: 54, height: 54 }} contentFit="contain" /> : <Store size={22} color="#CBD5E1" />}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.storeTitle} numberOfLines={1}>
                    {storeName}
                  </Text>
                  <Text style={styles.storeSub}>Official brand store on Anushka Connect</Text>
                </View>
              </View>
              {!!brand?.description && <Text style={styles.desc}>{brand.description}</Text>}
            </View>

            <View style={s.productsBox}>
              <View style={styles.tabsRow}>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {TABS.map((t) => (
                    <Pressable key={t.id} onPress={() => setTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} style={[styles.tab, tab === t.id ? styles.tabOn : styles.tabOff]}>
                      <Text style={[styles.tabText, { color: tab === t.id ? "#FFFFFF" : "#475569" }]}>{t.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.count}>
                  {total} {total === 1 ? "Product" : "Products"}
                </Text>
              </View>

              {loadingProducts || loadingBrand ? (
                <View style={styles.grid}>
                  {[1, 2, 3, 4].map((i) => (
                    <View key={i} style={[s.skel, { width: "100%", height: 120, aspectRatio: undefined }]} />
                  ))}
                </View>
              ) : products.length === 0 ? (
                <View style={s.empty}>
                  <View style={s.emptyIcon}>
                    <PackageX size={32} color="#94A3B8" />
                  </View>
                  <Text style={s.emptyTitle}>No products yet</Text>
                  <Text style={s.emptyText}>Products of this brand will appear here.</Text>
                </View>
              ) : (
                <>
                  <View style={{ paddingVertical: 4 }}>
                    {products.map((p) => (
                      <ProductCard key={p._id} product={p} layout="row" />
                    ))}
                  </View>
                  {hasMore && <ViewMore loading={loadingMore} onPress={() => fetchProducts(page + 1, true)} />}
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  storeTitle: { fontSize: 18, fontFamily: fonts.extrabold, color: "#0F172A" },
  storeSub: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B" },
  desc: { marginTop: 12, fontSize: 14, fontFamily: fonts.regular, color: "#475569", lineHeight: 22 },
  tabsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingHorizontal: 4, gap: 8 },
  tab: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  tabOn: { backgroundColor: "#0F172A" },
  tabOff: { backgroundColor: "#F1F5F9" },
  tabText: { fontSize: 12, fontFamily: fonts.bold },
  count: { fontSize: 12, fontFamily: fonts.semibold, color: "#64748B" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingVertical: 8 },
  homeBtn: { marginTop: 16, backgroundColor: "#2563EB", borderRadius: 8, paddingHorizontal: 20, paddingVertical: 8 },
  homeBtnText: { fontSize: 14, fontFamily: fonts.bold, color: "#FFFFFF" },
});

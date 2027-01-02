import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, FlatList, ScrollView, Modal, StyleSheet, ActivityIndicator } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Search, ShoppingCart, X, SlidersHorizontal, Check, RotateCcw } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { useCart } from "../cart/CartContext";
import ProductCard from "../components/ProductCard";
import { extractItems } from "../utils/productUtils";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { reloadPages } from "../live/pages";
import SlideModal from "../components/SlideModal";

// Port of customer/pages/ProductsPage.jsx (phone layout): sky-blue header with search, header-category chips,
// Sort sheet, two-column infinite product list.
const PRODUCT_BATCH_SIZE = 24;
const SORT_OPTIONS = [
  { id: "relevance", label: "Relevance (Default)" },
  { id: "price_asc", label: "Price: Low to High" },
  { id: "price_desc", label: "Price: High to Low" },
  { id: "discount", label: "Discount: High to Low" },
  { id: "newest", label: "Newest First" },
];
const mapSortToServer = (sort) => {
  switch (sort) {
    case "price_asc":
      return "price-asc";
    case "price_desc":
      return "price-desc";
    case "discount":
      return "discount";
    case "popularity":
      return "stock-desc";
    default:
      return "newest";
  }
};

let headerCache = [];

export default function ProductsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { cartCount } = useCart();

  const initialQuery = String(params.q || params.search || "");
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [selectedHeaderId, setSelectedHeaderId] = useState(String(params.category || "all"));
  const [headerCategories, setHeaderCategories] = useState(headerCache);
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProductsCount, setTotalProductsCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [activeSort, setActiveSort] = useState("relevance");
  const [isSortOpen, setIsSortOpen] = useState(false);
  const activeFetchIdRef = useRef(0);
  const listRef = useRef(null);

  // a new ?q= / ?category= (e.g. coming back from the search page) updates the screen
  useEffect(() => {
    const q = String(params.q || params.search || "");
    if (q) {
      setSearchQuery(q);
      setDebouncedQuery(q);
    }
    if (params.category) setSelectedHeaderId(String(params.category));
    else if (q) setSelectedHeaderId("all"); // a new search looks in every category
  }, [params.q, params.search, params.category]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await customerApi.getCategories();
        const data = res?.data || res;
        const list = Array.isArray(data?.results) ? data.results : Array.isArray(data?.result) ? data.result : Array.isArray(data) ? data : [];
        if (!cancelled && list.length > 0) {
          headerCache = list.filter((c) => c.type === "header" && c.name?.toLowerCase() !== "all" && c.status !== "inactive");
          setHeaderCategories(headerCache);
        }
      } catch {
        // chips stay as they are
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const buildParams = useCallback(
    (pageNo) => {
      const p = { page: pageNo, limit: PRODUCT_BATCH_SIZE, sort: mapSortToServer(activeSort) };
      if (debouncedQuery.trim()) {
        p.search = debouncedQuery.trim();
        if (activeSort === "relevance") p.sort = "relevance"; // best match on top
      }
      if (selectedHeaderId && selectedHeaderId !== "all") p.headerId = selectedHeaderId;
      return p;
    },
    [activeSort, debouncedQuery, selectedHeaderId],
  );

  const loadFirstPage = useCallback(async () => {
    const fetchId = ++activeFetchIdRef.current;
    setIsLoading(true);
    setLoadFailed(false);
    try {
      const res = await customerApi.getProducts(buildParams(1));
      if (activeFetchIdRef.current !== fetchId) return;
      const data = res?.data || res;
      const raw = data?.result;
      const items = extractItems(res);
      const total = Number(raw?.total ?? data?.total ?? items.length);
      const totalP = Number(raw?.totalPages ?? data?.totalPages ?? (Math.ceil(total / PRODUCT_BATCH_SIZE) || 1));
      setProducts(items);
      setPage(1);
      setTotalPages(Math.max(1, totalP));
      setTotalProductsCount(total);
    } catch {
      if (activeFetchIdRef.current === fetchId) {
        setProducts([]);
        setPage(1);
        setTotalPages(1);
        setTotalProductsCount(0);
        setLoadFailed(true);
      }
    } finally {
      if (activeFetchIdRef.current === fetchId) setIsLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  const fetchNextPage = useCallback(async () => {
    if (isLoading || isLoadingMore || page >= totalPages) return;
    const nextPage = page + 1;
    const fetchId = activeFetchIdRef.current;
    setIsLoadingMore(true);
    try {
      const res = await customerApi.getProducts(buildParams(nextPage));
      if (activeFetchIdRef.current !== fetchId) return;
      const data = res?.data || res;
      const raw = data?.result;
      const items = extractItems(res);
      if (items.length > 0) {
        setProducts((prev) => {
          const seen = new Set(prev.map((p) => String(p._id || p.id)));
          return [...prev, ...items.filter((p) => !seen.has(String(p._id || p.id)))];
        });
      }
      setPage(nextPage);
      setTotalPages(Math.max(1, Number(raw?.totalPages ?? data?.totalPages ?? totalPages)));
      setTotalProductsCount(Number(raw?.total ?? data?.total ?? totalProductsCount));
    } catch {
      // the next scroll tries again
    } finally {
      if (activeFetchIdRef.current === fetchId) setIsLoadingMore(false);
    }
  }, [isLoading, isLoadingMore, page, totalPages, buildParams, totalProductsCount]);

  // quiet reload: the category chips and every product page on screen; the list does not move
  useLiveRefresh(async () => {
    customerApi
      .getCategories()
      .then((res) => {
        const list = res?.data?.results || res?.data?.result || [];
        headerCache = list.filter((c) => c.type === "header" && c.name?.toLowerCase() !== "all" && c.status !== "inactive");
        setHeaderCategories(headerCache);
      })
      .catch(() => {});
    if (isLoading || isLoadingMore) return;
    const fetchId = activeFetchIdRef.current;
    const fresh = await reloadPages(async (pageNo) => {
      const res = await customerApi.getProducts(buildParams(pageNo));
      const data = res?.data || res;
      const raw = data?.result;
      const items = extractItems(res);
      return { items, total: Number(raw?.total ?? data?.total ?? items.length), totalPages: Number(raw?.totalPages ?? data?.totalPages ?? 1) };
    }, page);
    if (!fresh || activeFetchIdRef.current !== fetchId) return;
    setProducts(fresh.items);
    setTotalProductsCount(fresh.last.total);
    setTotalPages(Math.max(1, fresh.last.totalPages));
    setLoadFailed(false);
  });

  const selectHeader = (id) => {
    setSelectedHeaderId(id);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  // one product per row: picture on the left, details on the right (the category chips above stay as they are)
  const renderItem = useCallback(({ item }) => <ProductCard product={item} layout="row" />, []);

  const chips = (
    <View style={styles.chipsBar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        <Chip label="All" selected={selectedHeaderId === "all"} onPress={() => selectHeader("all")} />
        {headerCategories.map((h) => (
          <Chip key={h._id} label={h.name} selected={String(selectedHeaderId) === String(h._id)} onPress={() => selectHeader(h._id)} />
        ))}
        {/* Sort is the last chip of the row: it scrolls with the categories and never covers them */}
        <Pressable onPress={() => setIsSortOpen(true)} style={[styles.sortBtn, activeSort !== "relevance" ? styles.sortBtnOn : null]}>
        <SlidersHorizontal size={13} color={activeSort !== "relevance" ? "#1D4ED8" : "#475569"} strokeWidth={2.2} />
        <Text style={[styles.sortText, activeSort !== "relevance" && { color: "#1D4ED8" }]}>Sort</Text>
        </Pressable>
      </ScrollView>
    </View>
  );

  const empty = isLoading ? (
    <View style={styles.skelGrid}>
      {Array.from({ length: 6 }).map((_, i) => (
        <View key={i} style={styles.skelRow}>
          <View style={{ width: 128, aspectRatio: 0.9, borderRadius: 12, backgroundColor: "#F0F0F0" }} />
          <View style={{ flex: 1 }}>
            <View style={[styles.skelLine, { width: "90%", marginTop: 4 }]} />
            <View style={[styles.skelLine, { width: "60%", marginTop: 8 }]} />
            <View style={[styles.skelLine, { width: "35%", marginTop: 12, height: 16 }]} />
            <View style={[styles.skelLine, { width: "50%", marginTop: 10, height: 16 }]} />
          </View>
        </View>
      ))}
    </View>
  ) : (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIcon}>
        <Search size={28} color="#3B82F6" />
      </View>
      <Text style={styles.emptyTitle}>{loadFailed ? "Could not load products" : "No products found"}</Text>
      <Text style={styles.emptyText}>
        {loadFailed
          ? "Check your internet and try again."
          : searchQuery
          ? `We couldn't find any products matching "${searchQuery}". Try different keywords.`
          : "No products available in this category yet."}
      </Text>
      <Pressable
        onPress={() => {
          if (loadFailed) {
            loadFirstPage();
            return;
          }
          setSearchQuery("");
          setSelectedHeaderId("all");
        }}
        style={styles.resetBtn}
      >
        <RotateCcw size={13} color="#FFFFFF" />
        <Text style={styles.resetText}>{loadFailed ? "Try again" : "Reset & View All Products"}</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={8} style={{ padding: 4, marginLeft: -4 }} accessibilityLabel="Back">
          <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.5} />
        </Pressable>
        <View style={styles.searchBox}>
          <Search size={16} color="#94A3B8" strokeWidth={2.2} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            placeholder="Search for products, brands and more"
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {!!searchQuery && (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8} accessibilityLabel="Clear search">
              <X size={15} color="#94A3B8" strokeWidth={2.5} />
            </Pressable>
          )}
        </View>
        <Pressable onPress={() => router.push("/cart")} style={{ padding: 4 }} accessibilityLabel="View Cart">
          <ShoppingCart size={23} color="#FFFFFF" strokeWidth={2} />
          {cartCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{cartCount}</Text>
            </View>
          )}
        </Pressable>
      </View>
      {chips}

      <FlatList
        ref={listRef}
        data={isLoading ? [] : products}
        keyExtractor={(item) => String(item.id || item._id)}
        renderItem={renderItem}
        contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 16 }}
        ListEmptyComponent={empty}
        ListFooterComponent={
          products.length > 0 && !isLoading ? (
            <View style={styles.footer}>
              {page < totalPages ? (
                <>
                  <ActivityIndicator size="small" color="#3B82F6" />
                  <Text style={styles.footerText}>Loading more products...</Text>
                </>
              ) : (
                <Text style={styles.footerText}>You've reached the end of this catalog</Text>
              )}
            </View>
          ) : null
        }
        onEndReached={fetchNextPage}
        onEndReachedThreshold={0.6}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={6}
        windowSize={7}
        removeClippedSubviews
      />

      <SlideModal dim="rgba(0,0,0,0.4)" visible={isSortOpen} transparent onRequestClose={() => setIsSortOpen(false)} statusBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setIsSortOpen(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]} onPress={() => {}}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Sort Products</Text>
              <Pressable onPress={() => setIsSortOpen(false)} hitSlop={8}>
                <X size={18} color="#94A3B8" />
              </Pressable>
            </View>
            <View style={{ marginTop: 12 }}>
              {SORT_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    setActiveSort(opt.id);
                    setIsSortOpen(false);
                  }}
                  style={styles.sortRow}
                >
                  <Text style={[styles.sortRowText, activeSort === opt.id && { fontFamily: fonts.bold, color: "#6666FF" }]}>{opt.label}</Text>
                  {activeSort === opt.id && <Check size={16} color="#6666FF" />}
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </SlideModal>
    </View>
  );
}

function Chip({ label, selected, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}>
      <Text style={[styles.chipText, { color: selected ? "#FFFFFF" : "#334155" }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { backgroundColor: "#0EA5E9", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 10, elevation: 4 },
  searchBox: { flex: 1, height: 36, backgroundColor: "#FFFFFF", borderRadius: 18, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { flex: 1, fontSize: 13, fontFamily: fonts.medium, color: "#0F172A", paddingVertical: 0 },
  badge: { position: "absolute", top: -4, right: -4, backgroundColor: "#FF6161", minWidth: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { fontSize: 10, fontFamily: fonts.black, color: "#FFFFFF" },
  chipsBar: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#F1F5F9", minHeight: 56 },
  chipsRow: { paddingHorizontal: 14, paddingVertical: 12, gap: 10, alignItems: "center" },
  chip: { paddingHorizontal: 16, minHeight: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: "#6666FF", borderColor: "transparent", elevation: 3, shadowColor: "#6666FF", shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  chipOff: { backgroundColor: "#F8FAFC", borderColor: "#E2E8F0" },
  chipText: { fontSize: 13, fontFamily: fonts.semibold },
  sortBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF" },
  sortBtnOn: { backgroundColor: "#EFF6FF", borderColor: "#60A5FA" },
  sortText: { fontSize: 13, fontFamily: fonts.semibold, color: "#475569" },
  skelGrid: { paddingHorizontal: 16 },
  skelRow: { flexDirection: "row", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  skelLine: { height: 14, backgroundColor: "#F1F5F9", borderRadius: 4 },
  emptyWrap: { paddingVertical: 80, paddingHorizontal: 16, alignItems: "center" },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#EFF6FF", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontFamily: fonts.bold, color: "#1E293B" },
  emptyText: { marginTop: 4, fontSize: 12, fontFamily: fonts.regular, color: "#64748B", textAlign: "center", maxWidth: 280 },
  resetBtn: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#FF793F", borderRadius: 20, flexDirection: "row", alignItems: "center", gap: 6 },
  resetText: { fontSize: 12, fontFamily: fonts.bold, color: "#FFFFFF" },
  footer: { paddingVertical: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  footerText: { fontSize: 12, fontFamily: fonts.medium, color: "#94A3B8" },
  backdrop: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  sheetTitle: { fontSize: 16, fontFamily: fonts.bold, color: "#0F172A" },
  sortRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12 },
  sortRowText: { fontSize: 14, fontFamily: fonts.medium, color: "#1E293B" },
});

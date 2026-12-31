import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, FlatList, ScrollView, StyleSheet, ActivityIndicator, useWindowDimensions } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Search, ShoppingCart, ImageOff, RotateCcw, LayoutGrid, ShoppingBag, X } from "lucide-react-native";
import { useCart } from "../cart/CartContext";
import { useLocation } from "../location/LocationContext";
import { customerApi } from "../api/customerApi";
import ProductCard from "../components/ProductCard";
import CategoryIcon from "../components/CategoryIcon";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { slugify } from "../utils/slug";
import { extractItems } from "../utils/productUtils";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { reloadPages } from "../live/pages";

// Port of customer/pages/CategoryProductsPage.jsx (phone layout). Works for the three web routes:
// /category/:header/:main?sub=, /category/sub/:sub and the legacy /category/:name.
const PRODUCT_BATCH_SIZE = 24;
let categoryTreeMemoryCache = null;

const normalizeCategoryParam = (val = "") => {
  if (!val) return "";
  let raw = String(val);
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // keep as is
  }
  return raw
    .toLowerCase()
    .trim()
    .replace(/&+/g, "and")
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const matchesCategory = (categoryObj, paramVal) => {
  if (!categoryObj || !paramVal) return false;
  const target = normalizeCategoryParam(paramVal);
  if (!target) return false;
  const bySlug = normalizeCategoryParam(categoryObj.slug);
  const byName = normalizeCategoryParam(categoryObj.name);
  const bySlugifiedName = normalizeCategoryParam(slugify(categoryObj.name));
  const rawId = String(categoryObj._id || categoryObj.id || "").toLowerCase();
  const rawParam = String(paramVal).toLowerCase().trim();
  if (
    target === bySlug ||
    target === byName ||
    target === bySlugifiedName ||
    rawParam === rawId ||
    target.replace(/-and-/g, "-") === bySlug.replace(/-and-/g, "-") ||
    target.replace(/-and-/g, "-") === byName.replace(/-and-/g, "-")
  ) {
    return true;
  }
  if (target.length >= 3 && (bySlug.includes(target) || byName.includes(target) || target.includes(bySlug))) return true;
  return false;
};

const mapSortToServer = (sort) => (sort === "price_asc" ? "price-asc" : sort === "price_desc" ? "price-desc" : "newest");
const isAllHeader = (h) => h?.slug === "all" || h?.name?.toLowerCase() === "all";
const idOf = (c) => c?._id || c?.id;

function resolveSelection(tree, headerCategories, { routeHeader, routeMain, routeSub, legacy, hintMainId, hintSubId }) {
  let matchedHeader = null;
  let matchedMain = null;
  let matchedSub = null;
  const subTarget = routeSub || hintSubId || null;
  const mainTarget = routeMain || hintMainId || null;
  const headerTarget = routeHeader || null;
  const findSub = (target) => {
    for (const header of tree) {
      if (isAllHeader(header)) continue;
      for (const main of header.children || []) {
        for (const sub of main.children || []) {
          if (matchesCategory(sub, target) || String(idOf(sub)).toLowerCase() === String(target).toLowerCase()) {
            return { header, main, sub };
          }
        }
      }
    }
    return null;
  };
  if (subTarget) {
    const hit = findSub(subTarget);
    if (hit) ({ header: matchedHeader, main: matchedMain, sub: matchedSub } = hit);
  }
  if (!matchedHeader && legacy) {
    const hit = findSub(legacy);
    if (hit) ({ header: matchedHeader, main: matchedMain, sub: matchedSub } = hit);
    if (!matchedMain) {
      for (const header of tree) {
        if (isAllHeader(header)) continue;
        for (const main of header.children || []) {
          if (matchesCategory(main, legacy) || String(idOf(main)).toLowerCase() === String(legacy).toLowerCase()) {
            matchedHeader = header;
            matchedMain = main;
            break;
          }
        }
        if (matchedMain) break;
      }
    }
    if (!matchedHeader) matchedHeader = tree.find((h) => !isAllHeader(h) && matchesCategory(h, legacy)) || null;
  }
  if (!matchedMain && mainTarget) {
    for (const header of tree) {
      if (isAllHeader(header)) continue;
      for (const main of header.children || []) {
        if (matchesCategory(main, mainTarget) || String(idOf(main)).toLowerCase() === String(mainTarget).toLowerCase()) {
          if (!matchedHeader) matchedHeader = header;
          matchedMain = main;
          break;
        }
      }
      if (matchedMain) break;
    }
  }
  if (!matchedHeader && headerTarget) matchedHeader = tree.find((h) => !isAllHeader(h) && matchesCategory(h, headerTarget)) || null;
  if (!matchedHeader && headerCategories.length > 0) matchedHeader = headerCategories.find((h) => !isAllHeader(h)) || headerCategories[0];
  if (!matchedHeader) return null;

  const children = matchedHeader.children || [];
  let activeMainId = "all";
  if (matchedMain) activeMainId = idOf(matchedMain);
  else if (routeMain) {
    const found = children.find((mc) => matchesCategory(mc, routeMain));
    if (found) activeMainId = idOf(found);
  } else if (hintMainId) activeMainId = hintMainId;
  else if (children.length > 0) activeMainId = idOf(children[0]);

  let activeSubId = "all";
  if (matchedSub) activeSubId = idOf(matchedSub);
  else if (subTarget) {
    const activeMain = children.find((mc) => String(idOf(mc)) === String(activeMainId));
    const subList = activeMain?.children?.length ? activeMain.children : children.flatMap((mc) => mc.children || []);
    const found = subList.find((s) => matchesCategory(s, subTarget) || String(idOf(s)).toLowerCase() === String(subTarget).toLowerCase());
    if (found) activeSubId = idOf(found);
    else if (hintSubId) activeSubId = hintSubId;
  }
  return { header: matchedHeader, mainCategories: children, mainId: String(activeMainId), subId: String(activeSubId) };
}

export default function CategoryProductsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams();
  const { cartCount } = useCart();
  const { currentLocation } = useLocation() || {};

  const routeHeader = params.header ? String(params.header) : "";
  const routeMain = params.main ? String(params.main) : "";
  const routeSub = params.sub ? String(params.sub) : "";
  const hintMainId = params.activeMainCategoryId ? String(params.activeMainCategoryId) : "";
  const hintSubId = params.activeSubcategoryId || params.subcategoryId ? String(params.activeSubcategoryId || params.subcategoryId) : "";
  // /category/:name (one segment) is the legacy form
  const legacy = routeHeader && !routeMain && !routeSub ? routeHeader : "";

  const [tree, setTree] = useState(() => categoryTreeMemoryCache?.tree || []);
  const [headerCategories, setHeaderCategories] = useState(() => categoryTreeMemoryCache?.headers || []);
  const [isLoading, setIsLoading] = useState(() => !categoryTreeMemoryCache);
  const [activeHeader, setActiveHeader] = useState(null);
  const [mainCategories, setMainCategories] = useState([]);
  const [selectedMainCatId, setSelectedMainCatId] = useState("all");
  const [selectedSubCatId, setSelectedSubCatId] = useState("all");
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProductsCount, setTotalProductsCount] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isProductsLoading, setIsProductsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [sortBy] = useState("relevance");
  const activeFetchIdRef = useRef(0);
  const subScrollRef = useRef(null);
  const subOffsets = useRef({});

  // 1. category tree
  const loadTree = useCallback(async () => {
    try {
      if (!categoryTreeMemoryCache) setIsLoading(true);
      const res = await customerApi.getCategories({ tree: true });
      const list = res?.data?.results || res?.data?.result || res?.data?.data || [];
      const headers = list.filter((c) => (c.type === "header" || !c.parentId) && c.slug !== "all" && c.name?.toLowerCase() !== "all");
      categoryTreeMemoryCache = { tree: list, headers };
      setTree(list);
      setHeaderCategories(headers);
    } catch {
      // the screen shows the empty state with a retry
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    loadTree();
  }, [loadTree]);
  const resolvedFor = useRef("");

  // 2. resolve header / main / sub from the route
  useEffect(() => {
    if (!tree.length) return;
    const sel = resolveSelection(tree, headerCategories, { routeHeader: routeMain ? routeHeader : "", routeMain, routeSub, legacy, hintMainId, hintSubId });
    if (!sel) return;
    setActiveHeader(sel.header);
    setMainCategories(sel.mainCategories);
    const routeKey = [routeHeader, routeMain, routeSub, legacy, hintMainId, hintSubId].join("|");
    if (resolvedFor.current === routeKey) {
      // the same page with a fresher category list: the customer's own choice stays while it still exists
      setSelectedMainCatId((prev) => (prev === "all" || sel.mainCategories.some((m) => String(idOf(m)) === prev) ? prev : sel.mainId));
      setSelectedSubCatId((prev) => (prev === "all" || sel.mainCategories.some((m) => (m.children || []).some((c) => String(idOf(c)) === prev)) ? prev : "all"));
      return;
    }
    resolvedFor.current = routeKey;
    setSelectedMainCatId(sel.mainId);
    setSelectedSubCatId(sel.subId);
  }, [tree, headerCategories, routeHeader, routeMain, routeSub, legacy, hintMainId, hintSubId]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearchQuery(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const buildParams = useCallback(
    (pageNo) => {
      const p = { page: pageNo, limit: PRODUCT_BATCH_SIZE, sort: mapSortToServer(sortBy) };
      if (selectedSubCatId && selectedSubCatId !== "all") p.subcategoryId = selectedSubCatId;
      else if (selectedMainCatId && selectedMainCatId !== "all") p.categoryId = selectedMainCatId;
      else if (activeHeader?._id) p.headerId = activeHeader._id;
      if (debouncedSearchQuery) p.search = debouncedSearchQuery;
      if (Number.isFinite(currentLocation?.latitude) && Number.isFinite(currentLocation?.longitude)) {
        p.lat = currentLocation.latitude;
        p.lng = currentLocation.longitude;
      }
      return p;
    },
    [selectedSubCatId, selectedMainCatId, activeHeader?._id, debouncedSearchQuery, sortBy, currentLocation?.latitude, currentLocation?.longitude],
  );

  // 3. first page
  const loadFirstPage = useCallback(async () => {
    if (routeMain && (!selectedMainCatId || selectedMainCatId === "all")) return;
    if (!activeHeader?._id && (!selectedMainCatId || selectedMainCatId === "all")) return;
    const fetchId = ++activeFetchIdRef.current;
    setIsProductsLoading(true);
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
      if (activeFetchIdRef.current === fetchId) setIsProductsLoading(false);
    }
  }, [buildParams, routeMain, selectedMainCatId, activeHeader?._id]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  // 4. next page when the list is near the bottom
  const fetchNextPage = useCallback(async () => {
    if (isProductsLoading || isLoadingMore || page >= totalPages) return;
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
  }, [isProductsLoading, isLoadingMore, page, totalPages, buildParams, totalProductsCount]);

  // quiet reload: the categories and every product page on screen; the list does not move
  useLiveRefresh(async () => {
    loadTree();
    if (isProductsLoading || isLoadingMore) return;
    if (!activeHeader?._id && (!selectedMainCatId || selectedMainCatId === "all")) return;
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

  const activeMainCategory = useMemo(() => {
    if (!mainCategories.length) return null;
    return mainCategories.find((c) => String(idOf(c)) === String(selectedMainCatId)) || (selectedMainCatId === "all" ? null : mainCategories[0]);
  }, [mainCategories, selectedMainCatId]);

  const availableSubCategories = useMemo(() => {
    if (!mainCategories.length) return [];
    if (selectedMainCatId && selectedMainCatId !== "all") {
      const main = mainCategories.find((c) => String(idOf(c)) === String(selectedMainCatId));
      return main?.children || [];
    }
    return mainCategories.flatMap((mc) => (Array.isArray(mc.children) ? mc.children : []));
  }, [mainCategories, selectedMainCatId]);

  const selectedSubCategory = useMemo(
    () => (selectedSubCatId === "all" ? null : availableSubCategories.find((s) => String(idOf(s)) === String(selectedSubCatId))),
    [availableSubCategories, selectedSubCatId],
  );

  // keep the chosen round filter centred (web: scrollIntoView inline centre)
  useEffect(() => {
    const x = subOffsets.current[selectedSubCatId];
    if (selectedSubCatId !== "all" && x != null) subScrollRef.current?.scrollTo({ x: Math.max(0, x - width / 2 + 30), animated: true });
  }, [selectedSubCatId, availableSubCategories, width]);

  const handleSubCatClick = (sub) => {
    if (sub === "all") setSelectedSubCatId("all");
    else setSelectedSubCatId(String(idOf(sub)));
  };

  const title = selectedSubCategory?.name || activeMainCategory?.name || activeHeader?.name || "Category Products";
  const shownCount = totalProductsCount > 0 ? totalProductsCount : products.length;
  const cardWidth = (width - 32 - 12) / 2;

  const goBack = () => {
    // back to the page the customer came from (for example the header category page); the Categories tab only when there is nothing behind
    if (router.canGoBack?.()) router.back();
    else router.navigate("/categories");
  };

  // one product per row: picture on the left, details on the right
  const renderItem = useCallback(({ item }) => <ProductCard product={item} layout="row" />, []);

  const header = (
    <View>
      {availableSubCategories.length > 0 && (
        <View style={styles.subSection}>
          <ScrollView ref={subScrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subRow}>
            <Pressable onPress={() => handleSubCatClick("all")} style={styles.subItem}>
              <View style={[styles.subCircle, selectedSubCatId === "all" ? styles.subCircleAllOn : styles.subCircleOff, { backgroundColor: selectedSubCatId === "all" ? "#6666FF" : "#F4F7FB" }]}>
                <LayoutGrid size={18} color={selectedSubCatId === "all" ? "#FFFFFF" : "#6666FF"} />
              </View>
              <Text style={[styles.subLabel, selectedSubCatId === "all" && styles.subLabelOn]} numberOfLines={1}>
                All
              </Text>
            </Pressable>
            {availableSubCategories.map((sub) => {
              const subId = String(idOf(sub));
              const selected = selectedSubCatId === subId;
              const img = sub.image || sub.icon;
              return (
                <Pressable key={subId} onPress={() => handleSubCatClick(sub)} onLayout={(e) => (subOffsets.current[subId] = e.nativeEvent.layout.x)} style={styles.subItem}>
                  <View style={[styles.subCircle, selected ? styles.subCircleSel : styles.subCircleOff, { backgroundColor: selected ? "rgba(102,102,255,0.08)" : "#FFFFFF" }]}>
                    {img ? (
                      <Image source={{ uri: applyCloudinaryTransform(img, IMAGE_PRESETS.ICON) }} style={{ width: 48, height: 48 }} contentFit="cover" />
                    ) : sub.iconId ? (
                      <CategoryIcon iconId={sub.iconId} size={20} color="#6666FF" />
                    ) : (
                      <ShoppingBag size={18} color="#6666FF" />
                    )}
                  </View>
                  <Text style={[styles.subLabel, selected && styles.subLabelOn]} numberOfLines={2}>
                    {sub.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      <View style={styles.titleBar}>
        {searchQuery.trim() ? (
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.searchStatus} numberOfLines={1}>
              Search in <Text style={{ fontFamily: fonts.bold, color: "#1E293B" }}>{selectedSubCategory?.name || activeMainCategory?.name || "Category"}</Text>: "{searchQuery}"
            </Text>
            <Text style={styles.count}>Found {shownCount} items</Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.count}>Showing {shownCount} items</Text>
          </View>
        )}
        {searchQuery.trim() ? (
          <Pressable onPress={() => setSearchQuery("")}>
            <Text style={styles.link}>Clear Search</Text>
          </Pressable>
        ) : (
          selectedSubCatId !== "all" && (
            <Pressable onPress={() => handleSubCatClick("all")}>
              <Text style={styles.link}>View All</Text>
            </Pressable>
          )
        )}
      </View>
      <View style={{ height: 8 }} />
    </View>
  );

  const empty = isProductsLoading ? (
    <View style={styles.skelGrid}>
      {Array.from({ length: 6 }).map((_, i) => (
        <View key={i} style={{ width: "100%", flexDirection: "row", gap: 12 }}>
          <View style={{ width: 128, aspectRatio: 0.9, borderRadius: 12, backgroundColor: "#F0F0F0" }} />
          <View style={{ flex: 1 }}>
            <View style={[styles.skelLine, { width: "90%", marginTop: 4 }]} />
            <View style={[styles.skelLine, { width: "60%", marginTop: 8 }]} />
            <View style={[styles.skelLine, { width: "35%", marginTop: 12, height: 16 }]} />
          </View>
        </View>
      ))}
    </View>
  ) : (
    <View style={styles.emptyCard}>
      <ImageOff size={40} color="#CBD5E1" />
      <Text style={styles.emptyTitle}>{loadFailed ? "Could not load products" : searchQuery ? "No Matching Products" : "No Products Available"}</Text>
      <Text style={styles.emptyText}>
        {loadFailed
          ? "Check your internet and try again."
          : searchQuery
          ? `No products match "${searchQuery}" in this category selection.`
          : "We couldn't find any products in this specific category selection."}
      </Text>
      <Pressable
        onPress={() => {
          if (loadFailed) loadFirstPage();
          else if (searchQuery) setSearchQuery("");
          else if (selectedSubCatId !== "all") handleSubCatClick("all");
          else loadFirstPage();
        }}
        style={styles.emptyBtn}
      >
        <RotateCcw size={13} color="#FFFFFF" />
        <Text style={styles.emptyBtnText}>
          {loadFailed ? "Try again" : searchQuery ? "Clear Search Filter" : selectedSubCatId !== "all" ? `View All ${activeMainCategory?.name || "Category"} Products` : "Refresh Products"}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={goBack} hitSlop={6} style={styles.topIcon} accessibilityLabel="Back to Categories">
          <ArrowLeft size={23} color="#FFFFFF" strokeWidth={2.4} />
        </Pressable>
        <View style={styles.searchPill}>
          <Search size={18} color="#878787" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={() => setDebouncedSearchQuery(searchQuery.trim())}
            returnKeyType="search"
            placeholder="Search for products, brands and more"
            placeholderTextColor="#878787"
            style={styles.searchInput}
          />
          {!!searchQuery && (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8} accessibilityLabel="Clear search">
              <X size={15} color="#94A3B8" />
            </Pressable>
          )}
        </View>
        <Pressable onPress={() => router.push("/cart")} style={styles.topIcon} accessibilityLabel="Cart">
          <ShoppingCart size={23} color="#FFFFFF" strokeWidth={2.2} />
          {cartCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{cartCount > 99 ? "99+" : cartCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {isLoading ? (
        <View style={{ padding: 16, gap: 16 }}>
          <View style={{ height: 80, backgroundColor: "#E2E8F0", borderRadius: 16 }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <View key={i} style={{ width: cardWidth, aspectRatio: 4 / 4.5, backgroundColor: "#E2E8F0", borderRadius: 16 }} />
            ))}
          </View>
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id || item._id)}
          renderItem={renderItem}
          contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 16 }}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={
            products.length > 0 ? (
              page < totalPages ? (
                <View style={styles.footer}>
                  <ActivityIndicator size="small" color="#3B82F6" />
                  <Text style={styles.footerText}>Loading more products...</Text>
                </View>
              ) : (
                <View style={styles.footer}>
                  <Text style={styles.footerText}>You've reached the end of this catalog</Text>
                </View>
              )
            ) : null
          }
          onEndReached={fetchNextPage}
          onEndReachedThreshold={0.6}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={6}
          windowSize={7}
          removeClippedSubviews
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FAFBFC" },
  topBar: { backgroundColor: "#028CE8", paddingHorizontal: 10, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  topIcon: { padding: 6 },
  searchPill: { flex: 1, height: 40, backgroundColor: "#FFFFFF", borderRadius: 20, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  searchInput: { flex: 1, fontSize: 13, fontFamily: fonts.regular, color: "#1E293B", paddingVertical: 0 },
  badge: { position: "absolute", top: -2, right: -2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: "#FFE11B", alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  badgeText: { fontSize: 10, fontFamily: fonts.black, color: "#0F172A" },
  subSection: { backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  subRow: { paddingTop: 14, paddingBottom: 10, paddingHorizontal: 16, gap: 14, alignItems: "flex-start" },
  subItem: { alignItems: "center" },
  subCircle: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  subCircleOff: { borderWidth: 1, borderColor: "rgba(226,232,240,0.9)" },
  subCircleSel: { borderWidth: 2, borderColor: "#6666FF" },
  subCircleAllOn: { borderWidth: 2, borderColor: "#6666FF" },
  subLabel: { marginTop: 6, fontSize: 10, fontFamily: fonts.medium, color: "#1E293B", textAlign: "center", maxWidth: 58, lineHeight: 12 },
  subLabelOn: { color: "#6666FF", fontFamily: fonts.bold },
  titleBar: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 15, fontFamily: fonts.bold, color: "#0F172A" },
  count: { fontSize: 11, fontFamily: fonts.medium, color: "#64748B" },
  searchStatus: { fontSize: 12, fontFamily: fonts.regular, color: "#475569" },
  link: { fontSize: 12, fontFamily: fonts.bold, color: "#6666FF" },
  skelGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  skelLine: { height: 14, backgroundColor: "#F1F5F9", borderRadius: 4 },
  emptyCard: { marginHorizontal: 12, marginVertical: 32, padding: 32, backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center" },
  emptyTitle: { marginTop: 8, fontSize: 16, fontFamily: fonts.bold, color: "#1E293B", textAlign: "center" },
  emptyText: { marginTop: 4, fontSize: 12, fontFamily: fonts.regular, color: "#64748B", textAlign: "center" },
  emptyBtn: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#6666FF", borderRadius: 20, flexDirection: "row", alignItems: "center", gap: 6 },
  emptyBtnText: { fontSize: 12, fontFamily: fonts.bold, color: "#FFFFFF" },
  footer: { paddingVertical: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  footerText: { fontSize: 12, fontFamily: fonts.medium, color: "#94A3B8" },
});

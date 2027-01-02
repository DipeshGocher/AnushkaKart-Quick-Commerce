import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, FlatList, ScrollView, StyleSheet } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, ArrowLeft, X, ArrowUpRight, History, Clock, Mic } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { useOpenProduct } from "../product/openProduct";
import VoiceSearchModal from "../components/VoiceSearchModal";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { extractItems, formatPrice, getProductPriceInfo } from "../utils/productUtils";
import { suggestBrands } from "../utils/searchSuggest";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

// Port of customer/pages/SearchPage.jsx: recent searches, live product + category suggestions, voice sheet.
const MAX_RECENT_SEARCHES = 12;
const RECENT_KEY = "appzeto_recent_searches";

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const openProduct = useOpenProduct();
  const inputRef = useRef(null);

  const incoming = String(params.q || "").trim();
  const [query, setQuery] = useState(incoming);
  const [liveProducts, setLiveProducts] = useState([]);
  const [liveCategories, setLiveCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [pastSearches, setPastSearches] = useState([]);
  const pastRef = useRef([]);

  const persist = (list) => {
    pastRef.current = list;
    setPastSearches(list);
    AsyncStorage.setItem(RECENT_KEY, JSON.stringify(list)).catch(() => {});
  };
  const saveSearch = (term) => {
    const clean = term?.trim();
    if (!clean) return;
    persist([clean, ...pastRef.current.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT_SEARCHES));
  };

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        if (!alive) return;
        let saved = [];
        try {
          saved = raw ? JSON.parse(raw) : [];
        } catch {
          saved = [];
        }
        const list = Array.isArray(saved) ? saved.filter((s) => typeof s === "string" && s.trim()).slice(0, MAX_RECENT_SEARCHES) : [];
        pastRef.current = list;
        setPastSearches(list);
        if (incoming) saveSearch(incoming);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // a new ?q= (voice from the home header) fills the box
  useEffect(() => {
    if (incoming && incoming !== query) {
      setQuery(incoming);
      saveSearch(incoming);
    }
  }, [incoming]); // eslint-disable-line react-hooks/exhaustive-deps

  const executeSearch = (term) => {
    const finalTerm = String(term ?? query).trim();
    if (!finalTerm) return;
    saveSearch(finalTerm);
    router.push({ pathname: "/products", params: { q: finalTerm } });
  };

  // the suggestions on screen are asked again when something changed
  const [liveKey, setLiveKey] = useState(0);
  useLiveRefresh(() => setLiveKey((k) => k + 1));

  // live suggestions (200 ms debounce)
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setLiveProducts([]);
      setLiveCategories([]);
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const [prodRes, catRes, brandRes] = await Promise.allSettled([
        customerApi.getProducts({ search: trimmed, limit: 12, sort: "relevance" }),
        customerApi.getCategories(),
        customerApi.getBrands(),
      ]);
      if (!current) return;
      if (brandRes.status === "fulfilled") {
        const list = brandRes.value?.data?.result || brandRes.value?.data?.results;
        setBrands(Array.isArray(list) ? list : []);
      }
      if (prodRes.status === "fulfilled") setLiveProducts(extractItems(prodRes.value));
      if (catRes.status === "fulfilled") {
        const raw = catRes.value?.data?.categories || catRes.value?.data?.results || catRes.value?.data?.result || catRes.value?.data || [];
        const matched = (Array.isArray(raw) ? raw : []).filter((c) => c.name?.toLowerCase().includes(trimmed.toLowerCase()));
        setLiveCategories(matched.slice(0, 4));
      }
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, liveKey]);

  // Typed: brand row, then the matching categories, then the matching products. Empty box: recent searches.
  const typed = query.trim();
  const brandRow = useMemo(() => suggestBrands(typed, brands, liveProducts), [typed, brands, liveProducts]);
  const suggestions = useMemo(() => {
    if (typed) {
      const items = [{ term: typed, type: "exact" }];
      liveCategories.forEach((cat) => items.push({ term: cat.name, categoryName: "Category", image: cat.image, type: "category" }));
      liveProducts.forEach((p) => {
        const img = p.mainImage || p.image || p.variants?.[0]?.images?.[0];
        items.push({ term: p.name || "", price: getProductPriceInfo(p).currentPrice, image: img, type: "product", product: p });
      });
      return items;
    }
    return pastSearches.slice(0, MAX_RECENT_SEARCHES).map((term) => ({ term, isRecent: true }));
  }, [typed, liveProducts, liveCategories, pastSearches]);

  const openBrand = (brand) => {
    saveSearch(brand.name);
    router.push({ pathname: "/brand/[slug]", params: { slug: brand.slug } });
  };

  const brandHeader =
    typed && brandRow.length > 0 ? (
      <View style={styles.brandBlock}>
        <Text style={styles.blockTitle}>Brands</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.brandRow}>
          {brandRow.map((b) => (
            <Pressable key={b.slug} onPress={() => openBrand(b)} style={styles.brand}>
              <View style={styles.brandLogo}>
                {b.logo ? (
                  <Image source={{ uri: applyCloudinaryTransform(b.logo, IMAGE_PRESETS.PRODUCT_THUMB) }} style={{ width: 44, height: 44 }} contentFit="contain" />
                ) : (
                  <Text style={styles.brandLetter}>{String(b.name).charAt(0).toUpperCase()}</Text>
                )}
              </View>
              <Text style={styles.brandName} numberOfLines={1}>
                {b.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    ) : null;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const hasQuery = !!query.trim();

  const renderItem = ({ item }) => (
    <Pressable
      onPress={() => (item.product ? openProduct(item.product) : executeSearch(item.term))}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: "#F1F5F9" }]}
    >
      <View style={styles.rowLeft}>
        <View style={styles.thumb}>
          {item.image ? (
            <Image source={{ uri: applyCloudinaryTransform(item.image, IMAGE_PRESETS.PRODUCT_THUMB) }} style={{ width: 44, height: 44 }} contentFit="contain" />
          ) : item.isRecent ? (
            <History size={16} color="#64748B" />
          ) : (
            <Search size={16} color="#64748B" />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.term} numberOfLines={1}>
            {item.term}
          </Text>
          {!!item.categoryName && (
            <Text style={styles.cat} numberOfLines={1}>
              {item.categoryName}
            </Text>
          )}
          {item.price > 0 && <Text style={styles.price}>{formatPrice(item.price)}</Text>}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 8 }}>
        {item.isRecent && (
          <Pressable onPress={() => persist(pastRef.current.filter((s) => s !== item.term))} hitSlop={6} style={{ padding: 6 }} accessibilityLabel="Remove search term">
            <X size={14} color="#CBD5E1" />
          </Pressable>
        )}
        <Pressable onPress={() => executeSearch(item.term)} hitSlop={6} style={{ padding: 4 }} accessibilityLabel="Search this term">
          <ArrowUpRight size={17} color="#94A3B8" strokeWidth={1.8} />
        </Pressable>
      </View>
    </Pressable>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={8} style={{ padding: 4, marginLeft: -4 }} accessibilityLabel="Back">
          <ArrowLeft size={22} color="#1E293B" strokeWidth={2.2} />
        </Pressable>
        <View style={styles.box}>
          <Search size={18} color="#94A3B8" strokeWidth={2.2} />
          <TextInput
            ref={inputRef}
            autoFocus
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => executeSearch(query)}
            returnKeyType="search"
            placeholder="Search for products, categories..."
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />
          {query ? (
            <Pressable
              onPress={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              hitSlop={8}
              accessibilityLabel="Clear"
            >
              <X size={16} color="#94A3B8" strokeWidth={2.5} />
            </Pressable>
          ) : (
            <Pressable onPress={() => setIsVoiceOpen(true)} hitSlop={8} accessibilityLabel="Search by voice">
              <Mic size={17} color="#64748B" strokeWidth={2.2} />
            </Pressable>
          )}
        </View>
      </View>

      {!hasQuery && pastSearches.length > 0 && (
        <View style={styles.recentBar}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Clock size={13} color="#64748B" />
            <Text style={styles.recentText}>Recent Searches ({pastSearches.length})</Text>
          </View>
          <Pressable onPress={() => persist([])}>
            <Text style={styles.clearAll}>Clear All</Text>
          </Pressable>
        </View>
      )}

      {!hasQuery && pastSearches.length === 0 && (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <History size={24} color="#94A3B8" />
          </View>
          <Text style={styles.emptyTitle}>No Recent Searches</Text>
          <Text style={styles.emptyText}>Search for groceries, fashion, electronics, and daily essentials.</Text>
        </View>
      )}

      <FlatList
        data={suggestions}
        keyExtractor={(item, index) => `${item.term}-${index}`}
        renderItem={renderItem}
        ListHeaderComponent={brandHeader}
        ListFooterComponent={
          typed && liveProducts.length > 0 ? (
            <Pressable onPress={() => executeSearch(typed)} style={styles.seeAll}>
              <Text style={styles.seeAllText} numberOfLines={1}>{`See all results for "${typed}"`}</Text>
            </Pressable>
          ) : null
        }
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: "#F1F5F9" }} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 64 }}
      />

      <VoiceSearchModal
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
        onQuerySubmit={(text) => {
          setQuery(text);
          saveSearch(text);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  box: { flex: 1, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "rgba(226,232,240,0.9)", borderRadius: 24, paddingHorizontal: 14, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, fontSize: 14, fontFamily: fonts.medium, color: "#0F172A", paddingVertical: 0 },
  recentBar: { backgroundColor: "#F8FAFC", borderBottomWidth: 1, borderBottomColor: "#F1F5F9", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10 },
  recentText: { fontSize: 12, fontFamily: fonts.semibold, color: "#475569" },
  clearAll: { fontSize: 11, fontFamily: fonts.bold, color: "#EA580C" },
  empty: { alignItems: "center", paddingVertical: 96, paddingHorizontal: 16 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontSize: 14, fontFamily: fonts.bold, color: "#1E293B", marginBottom: 4 },
  emptyText: { fontSize: 12, fontFamily: fonts.regular, color: "#94A3B8", textAlign: "center", maxWidth: 240 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12 },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 14, flex: 1, minWidth: 0 },
  thumb: { width: 44, height: 44, borderRadius: 8, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  term: { fontSize: 14, fontFamily: fonts.semibold, color: "#0F172A", lineHeight: 19 },
  cat: { fontSize: 12, fontFamily: fonts.medium, color: "#2563EB", marginTop: 2 },
  price: { fontSize: 13, fontFamily: fonts.bold, color: "#0F172A", marginTop: 2 },
  brandBlock: { paddingTop: 12, paddingBottom: 10, borderBottomWidth: 8, borderBottomColor: "#F8FAFC" },
  blockTitle: { fontSize: 12, fontFamily: fonts.bold, color: "#475569", paddingHorizontal: 16, marginBottom: 10 },
  brandRow: { paddingHorizontal: 16, gap: 14 },
  brand: { width: 64, alignItems: "center", gap: 6 },
  brandLogo: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  brandLetter: { fontSize: 20, fontFamily: fonts.bold, color: "#475569" },
  brandName: { fontSize: 11, fontFamily: fonts.semibold, color: "#0F172A", textAlign: "center" },
  seeAll: { margin: 16, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: "#BFDBFE", backgroundColor: "#EFF6FF", alignItems: "center" },
  seeAllText: { fontSize: 13, fontFamily: fonts.bold, color: "#1D4ED8" },
});

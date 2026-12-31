import { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator, useWindowDimensions } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Mic, Search, ShoppingBag, ShoppingCart, X } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { useCart } from "../cart/CartContext";
import CategoryIcon from "../components/CategoryIcon";
import VoiceSearchModal from "../components/VoiceSearchModal";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { slugify } from "../utils/slug";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

// Port of customer/pages/CategoriesPage.jsx (phone layout): left sidebar of header categories, right pane of
// main categories (3 columns) and sub categories.
let memoryCategoriesCache = null;

const isAllOrForYou = (cat) => {
  if (!cat) return false;
  const name = String(cat.name || "").trim().toLowerCase();
  const slug = String(cat.slug || "").trim().toLowerCase();
  return name === "for you" || name === "all" || slug === "all";
};
const bySort = (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

function parseTree(tree) {
  const allHeader = tree.find((h) => {
    const slug = String(h?.slug || "").trim().toLowerCase();
    const name = String(h?.name || "").trim().toLowerCase();
    return slug === "all" || name === "all";
  });
  const forYouImage = allHeader?.image?.url || (typeof allHeader?.image === "string" ? allHeader.image : null);
  const forYouIconId = allHeader?.iconId || "";
  const sections = tree
    .filter((header) => !isAllOrForYou(header))
    .map((header) => {
      const hId = header._id || header.id;
      const hSlug = header.slug || slugify(header.name);
      return {
        id: hId,
        name: header.name,
        slug: hSlug,
        image: header.image || "",
        iconId: header.iconId || "",
        sortOrder: header.sortOrder || 0,
        categories: (header.children || [])
          .map((category) => {
            const cId = category._id || category.id;
            const cSlug = category.slug || slugify(category.name);
            return {
              id: cId,
              name: category.name,
              slug: cSlug,
              image: category.image || category.icon || "",
              sortOrder: category.sortOrder || 0,
              headerId: hId,
              headerName: header.name,
              headerSlug: hSlug,
              subcategories: (category.children || [])
                .map((sub) => ({
                  id: sub._id || sub.id,
                  name: sub.name,
                  slug: sub.slug || slugify(sub.name),
                  image: sub.image || sub.icon || "",
                  sortOrder: sub.sortOrder || 0,
                  parentId: cId,
                  parentName: category.name,
                  parentSlug: cSlug,
                  headerId: hId,
                  headerName: header.name,
                  headerSlug: hSlug,
                }))
                .sort(bySort),
            };
          })
          .sort(bySort),
      };
    })
    .filter((header) => header.categories.length > 0)
    .sort(bySort);
  return { sections, forYouImage, forYouIconId };
}

export default function CategoriesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { cartCount } = useCart();
  const [data, setData] = useState(() => memoryCategoriesCache);
  const [isLoading, setIsLoading] = useState(() => !memoryCategoriesCache);
  const [failed, setFailed] = useState(false);
  const [activeHeaderId, setActiveHeaderId] = useState("for_you");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const paneRef = useRef(null);

  // quiet when a list is already shown: used on open and again when the admin changed a category
  const load = useCallback(async () => {
    if (!memoryCategoriesCache) setIsLoading(true);
    try {
      const response = await customerApi.getCategories({ tree: "true", catalogType: "all" });
      if (!response.data?.success) return;
      const tree = response.data.results || response.data.result || response.data.data || [];
      memoryCategoriesCache = parseTree(tree);
      setData(memoryCategoriesCache);
      setFailed(false);
    } catch {
      if (!memoryCategoriesCache) setFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(load);

  const sections = data?.sections || [];
  const query = searchQuery.trim().toLowerCase();
  const visibleSections = useMemo(
    () =>
      sections
        .map((section) => ({
          ...section,
          categories: section.categories.filter(
            (category) => !query || category.name.toLowerCase().includes(query) || (category.subcategories || []).some((sub) => sub.name.toLowerCase().includes(query)),
          ),
        }))
        .filter((section) => !query || section.categories.length > 0 || section.name.toLowerCase().includes(query)),
    [sections, query],
  );

  const isForYouActive = activeHeaderId === "for_you";
  const activeSection = isForYouActive ? null : visibleSections.find((s) => s.id === activeHeaderId) || visibleSections[0] || null;

  useEffect(() => {
    if (activeHeaderId === "for_you") return;
    if (activeSection && activeSection.id !== activeHeaderId) setActiveHeaderId(activeSection.id);
  }, [activeSection, activeHeaderId]);

  const selectHeader = (id) => {
    setActiveHeaderId(id);
    paneRef.current?.scrollTo({ y: 0, animated: false });
  };

  const submitSearch = () => {
    if (searchQuery.trim()) router.push({ pathname: "/search", params: { q: searchQuery.trim() } });
  };

  const openVoice = () => setIsVoiceOpen(true);

  const openTile = (tile, isSub) => {
    const headerSlug = tile.headerSlug || slugify(tile.headerName || "");
    const mainSlug = isSub ? tile.parentSlug || slugify(tile.parentName || "") : tile.slug || slugify(tile.name || "");
    const params = {
      header: headerSlug,
      main: mainSlug,
      headerName: tile.headerName || "",
      mainCategoryName: isSub ? tile.parentName || "" : tile.name || "",
      activeMainCategoryId: String(isSub ? tile.parentId : tile.id),
    };
    if (isSub) {
      params.sub = tile.slug || slugify(tile.name || "");
      params.subCategoryName = tile.name || "";
      params.activeSubcategoryId = String(tile.id);
    }
    router.push({ pathname: "/category/[header]/[main]", params });
  };

  const sidebarWidth = Math.min(88, Math.max(76, width * 0.24));
  const contentWidth = width - sidebarWidth - 28; // content padding 14 each side
  const tileCell = (contentWidth - 28) / 3; // column gap 14

  const renderGrid = (tiles, isSub) => (
    <View style={styles.grid}>
      {tiles.map((tile, idx) => (
        <Tile key={`${tile.id}-${idx}`} tile={tile} cell={tileCell} onPress={() => openTile(tile, isSub)} eager={idx < 6} />
      ))}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Pressable onPress={() => router.replace("/")} hitSlop={6} style={styles.iconBtn} accessibilityLabel="Back to home">
              <ArrowLeft size={24} color="#111827" strokeWidth={2.5} />
            </Pressable>
            <Text style={styles.title} numberOfLines={1}>
              All Categories
            </Text>
          </View>
          <View style={styles.headerRight}>
            <Pressable onPress={() => setIsSearchOpen((o) => !o)} style={styles.iconBtn} accessibilityLabel="Search categories">
              {isSearchOpen ? <X size={24} color="#111827" strokeWidth={2.2} /> : <Search size={24} color="#111827" strokeWidth={2.2} />}
            </Pressable>
            <Pressable onPress={() => router.push("/cart")} style={styles.iconBtn} accessibilityLabel="Open cart">
              <ShoppingCart size={24} color="#111827" strokeWidth={2.2} />
              {cartCount > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartCount}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
        {isSearchOpen && (
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <View style={styles.searchBox}>
              <Search size={17} color="#94A3B8" />
              <TextInput
                autoFocus
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={submitSearch}
                returnKeyType="search"
                placeholder="Search categories"
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
              />
              {searchQuery ? (
                <Pressable onPress={() => setSearchQuery("")} hitSlop={8} accessibilityLabel="Clear search">
                  <X size={16} color="#64748B" />
                </Pressable>
              ) : (
                <Pressable onPress={openVoice} hitSlop={8} accessibilityLabel="Voice search">
                  <Mic size={17} color="#475569" />
                </Pressable>
              )}
            </View>
          </View>
        )}
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#2563EB" />
        </View>
      ) : sections.length === 0 ? (
        <View style={styles.center}>
          <ShoppingBag size={34} color="#64748B" />
          <Text style={styles.emptyTitle}>{failed ? "Could not load categories" : "No Categories Found"}</Text>
          <Text style={styles.emptyText}>{failed ? "Check your internet and open this page again." : "Categories will appear here once added from the admin panel."}</Text>
        </View>
      ) : (
        <View style={styles.browser}>
          <ScrollView style={[styles.sidebar, { width: sidebarWidth }]} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
            <SidebarItem active={isForYouActive} label="For You" onPress={() => selectHeader("for_you")}>
              {data?.forYouImage ? (
                <Image source={{ uri: applyCloudinaryTransform(data.forYouImage, IMAGE_PRESETS.ICON) }} style={styles.sideImg} contentFit="contain" />
              ) : data?.forYouIconId ? (
                <CategoryIcon iconId={data.forYouIconId} size={28} color="#64748B" />
              ) : (
                <View style={styles.forYouFallback}>
                  <ShoppingBag size={20} color="#FFFFFF" />
                </View>
              )}
            </SidebarItem>
            {visibleSections.map((section) => (
              <SidebarItem key={section.id} active={activeHeaderId === section.id} label={section.name} onPress={() => selectHeader(section.id)}>
                {section.image ? (
                  <Image source={{ uri: applyCloudinaryTransform(section.image, IMAGE_PRESETS.ICON) }} style={styles.sideImg} contentFit="contain" />
                ) : (
                  <CategoryIcon iconId={section.iconId} size={28} color="#64748B" />
                )}
              </SidebarItem>
            ))}
          </ScrollView>

          <ScrollView ref={paneRef} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
            {isForYouActive ? (
              visibleSections.map((header) =>
                header.categories.length === 0 ? null : (
                  <View key={header.id} style={{ marginBottom: 24 }}>
                    <Text style={styles.sectionTitle}>{header.name}</Text>
                    {renderGrid(header.categories, false)}
                  </View>
                ),
              )
            ) : activeSection ? (
              <View>
                {query && activeSection.categories.length === 0 ? (
                  <Text style={styles.noMatch}>No categories matching “{searchQuery}”.</Text>
                ) : (
                  renderGrid(activeSection.categories, false)
                )}
                {activeSection.categories.some((c) => c.subcategories?.length) && (
                  <>
                    <View style={styles.dividerRow}>
                      <View style={styles.line} />
                      <Text style={styles.dividerText}>SUB CATEGORIES</Text>
                      <View style={styles.line} />
                    </View>
                    {renderGrid(
                      activeSection.categories.flatMap((c) => c.subcategories || []),
                      true,
                    )}
                  </>
                )}
              </View>
            ) : null}
          </ScrollView>
        </View>
      )}
      <VoiceSearchModal isOpen={isVoiceOpen} onClose={() => setIsVoiceOpen(false)} onQuerySubmit={(text) => setSearchQuery(text)} />
    </View>
  );
}

function SidebarItem({ active, label, onPress, children }) {
  return (
    <Pressable onPress={onPress} style={[styles.sideItem, active && styles.sideItemActive]} accessibilityState={{ selected: active }}>
      {active && <View style={styles.sideBar} />}
      <View style={styles.sideIcon}>{children}</View>
      <Text style={[styles.sideLabel, active && { fontFamily: fonts.bold, color: "#245BD6" }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const Tile = memo(function Tile({ tile, cell, onPress }) {
  const uri = tile.image ? applyCloudinaryTransform(tile.image, IMAGE_PRESETS.CATEGORY_TILE) : null;
  return (
    <Pressable onPress={onPress} style={{ width: cell, alignItems: "center" }}>
      <View style={styles.tileImg}>
        {uri ? <Image source={{ uri }} style={{ width: 72, height: 72 }} contentFit="cover" /> : <ShoppingBag size={24} color="#94A3B8" />}
      </View>
      <Text style={styles.tileName} numberOfLines={2}>
        {tile.name}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { backgroundColor: "#FFFFFF" },
  headerRow: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: { height: 40, minWidth: 36, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontFamily: fonts.bold, color: "#111827", flexShrink: 1 },
  cartBadge: { position: "absolute", right: -6, top: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  cartBadgeText: { fontSize: 10.5, fontFamily: fonts.bold, color: "#FFFFFF" },
  searchBox: { height: 40, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#F8FAFC", paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: "#111827", paddingVertical: 0 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  emptyTitle: { marginTop: 12, fontFamily: fonts.semibold, color: "#64748B", fontSize: 14 },
  emptyText: { marginTop: 4, fontFamily: fonts.regular, color: "#64748B", fontSize: 14, textAlign: "center" },
  browser: { flex: 1, flexDirection: "row" },
  sidebar: { flexGrow: 0, backgroundColor: "#F1F2F5", borderRightWidth: 1, borderRightColor: "#E5E7EB" },
  sideItem: { height: 82, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 4, backgroundColor: "#F1F2F5", borderBottomWidth: 1, borderBottomColor: "#E2E4E8" },
  sideItemActive: { backgroundColor: "#FFFFFF" },
  sideBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3.5, borderTopRightRadius: 3, borderBottomRightRadius: 3, backgroundColor: "#245BD6" },
  sideIcon: { width: 44, height: 36, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  sideImg: { width: 44, height: 36 },
  sideLabel: { fontSize: 10, lineHeight: 12, fontFamily: fonts.medium, color: "#73819A", textAlign: "center", maxWidth: 70 },
  forYouFallback: { width: 36, height: 36, borderRadius: 16, backgroundColor: "#8B5CF6", alignItems: "center", justifyContent: "center" },
  sectionTitle: { marginBottom: 12, fontSize: 15, fontFamily: fonts.bold, color: "#171717" },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 18 },
  tileImg: { width: 72, height: 72, borderRadius: 18, backgroundColor: "#F4F4F4", borderWidth: 1, borderColor: "#E5E7EB", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  tileName: { marginTop: 6, minHeight: 26, maxWidth: 74, textAlign: "center", fontSize: 10.5, lineHeight: 13, fontFamily: fonts.semibold, color: "#0A2540" },
  dividerRow: { marginVertical: 20, flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: 1, backgroundColor: "#E2E8F0" },
  dividerText: { fontSize: 11, fontFamily: fonts.semibold, color: "#94A3B8", letterSpacing: 0.8 },
  noMatch: { paddingVertical: 24, textAlign: "center", fontSize: 12, color: "#64748B", fontFamily: fonts.regular },
});

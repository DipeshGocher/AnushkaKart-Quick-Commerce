import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, ActivityIndicator, RefreshControl, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter, useLocalSearchParams } from "../../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Search, PackageOpen } from "lucide-react-native";
import { customerApi } from "../../api/customerApi";
import { clearApiCache } from "../../api/dedupe";
import { useSettings } from "../../settings/SettingsContext";
import { useLocation } from "../../location/LocationContext";
import CategoryIcon from "../CategoryIcon";
import HeroCarousel from "./HeroCarousel";
import { SectionBanner } from "./SectionBanner";
import BrandStrip from "./BrandStrip";
import DealsOfTheDay, { pickDealProducts } from "./DealsOfTheDay";
import NewArrivals from "./NewArrivals";
import ForYouSection from "./ForYouSection";
import useLiveRefresh from "../../live/useLiveRefresh";
import { refreshEverything } from "../../live/live";
import DeferredSection, { ScrollPositionContext } from "../DeferredSection";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { handleBannerPress } from "../../utils/bannerLink";
import { slugify } from "../../utils/slug";
import { extractItems } from "../../utils/productUtils";
import { colors, fonts } from "../../theme";

// The page of one header category (Mobile, Electronics, ...): white search bar, banners, main categories, Favourite
// Brands, Deals of the Day (the products the admin picked for this header), New Arrivals (this header's newest
// products), a promo banner and the product grid with one tab per main category.
const TILE_BG = "#F6F5F1"; // off-white, the same for every tile
const normalize = (v) => String(v || "").toLowerCase().trim().replace(/&+/g, "and").replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
const idOf = (c) => String(c?._id || c?.id || "");
const parentIdOf = (c) => String(c?.parentId?._id || c?.parentId || c?.headerId?._id || c?.headerId || "");

export default function HeaderPageScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height: screenH } = useWindowDimensions();
  const params = useLocalSearchParams();
  const param = String(params?.slug || "");
  const { settings } = useSettings();
  const { currentLocation } = useLocation();

  const [all, setAll] = useState(null); // every category (header / main / sub)
  const [failed, setFailed] = useState(false);
  const [heroConfig, setHeroConfig] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [scrollBottom, setScrollBottom] = useState(screenH);
  const [loadMoreSignal, setLoadMoreSignal] = useState(0);
  const lastLoadMoreAt = useRef(0);
  const [reload, setReload] = useState(0);
  const [hasProducts, setHasProducts] = useState(null); // null = still checking

  // read this page again, quietly, when something changed (a deleted / edited product or category must not linger).
  // New Arrivals, the product grid and the brands reload themselves.
  const reloadPage = useCallback(() => setReload((n) => n + 1), []);
  useLiveRefresh(reloadPage);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    customerApi
      .getCategories()
      .then((res) => {
        if (!alive) return;
        setAll(res?.data?.results || res?.data?.result || []);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [reload]);

  const header = useMemo(() => {
    if (!all) return null;
    const wanted = normalize(param);
    const headers = all.filter((c) => c.type === "header");
    return headers.find((h) => idOf(h) === param || normalize(h.slug) === wanted || normalize(h.name) === wanted) || null;
  }, [all, param]);
  const headerId = idOf(header);

  const mains = useMemo(() => {
    if (!all || !headerId) return [];
    return all
      .filter((c) => c.type === "category" && parentIdOf(c) === headerId)
      .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || String(a.name).localeCompare(String(b.name)));
  }, [all, headerId]);

  // another header: forget the old page (a reload keeps it on screen until the new data is here)
  useEffect(() => {
    setHeroConfig(null);
    setHasProducts(null);
  }, [headerId]);

  useEffect(() => {
    if (!headerId) return undefined;
    let alive = true;
    customerApi
      .getHeroConfig({ pageType: "header", headerId })
      .then((res) => {
        const data = res?.data?.result || res?.data || res;
        if (alive && data) setHeroConfig(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [headerId, reload]);

  // does this header have any product at all? (decides if the product sections are shown)
  useEffect(() => {
    if (!headerId) return undefined;
    let alive = true;
    const params = { headerId, limit: 1, page: 1, conditionType: "all" };
    if (Number.isFinite(currentLocation?.latitude) && Number.isFinite(currentLocation?.longitude)) {
      params.lat = currentLocation.latitude;
      params.lng = currentLocation.longitude;
    }
    customerApi
      .getProducts(params)
      .then((res) => alive && setHasProducts(extractItems(res?.data).length > 0))
      .catch(() => alive && setHasProducts(true)); // could not check: show the sections, they handle an empty list themselves
    return () => {
      alive = false;
    };
  }, [headerId, reload, currentLocation?.latitude, currentLocation?.longitude]);

  const hSlug = header?.slug || slugify(header?.name || "");
  const openMain = (cat) => {
    const mSlug = cat.slug || slugify(cat.name || "");
    if (hSlug && mSlug) router.push({ pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug } });
  };

  // banners of this page (Banner Manager); none added -> no banner and no empty space
  const cmsBanners = useMemo(() => (heroConfig?.banners?.items || []).filter((b) => b && b.imageUrl && b.status !== "inactive"), [heroConfig]);
  const single = useMemo(() => (cmsBanners.length === 1 ? { source: { uri: applyCloudinaryTransform(cmsBanners[0].imageUrl, IMAGE_PRESETS.BANNER) }, link: cmsBanners[0] } : null), [cmsBanners]);

  // Deals of the Day: the products the admin picked for this header (Admin CMS > Page Content > this page > Deals of the Day)
  const dealProducts = useMemo(() => pickDealProducts({ selected: heroConfig?.topDealsProductIds || [] }), [heroConfig]);
  const dealsTitle = useMemo(() => {
    if (heroConfig?.topDealsTitle?.trim()) return heroConfig.topDealsTitle.trim();
    const slugKey = header?.slug || "";
    return settings?.categoryTopDeals?.[slugKey]?.title?.trim() || settings?.categoryTopDeals?.[headerId]?.title?.trim() || "Deals Of The Day";
  }, [heroConfig, settings?.categoryTopDeals, header, headerId]);

  // promo banner (Banner Manager > this page > Below Top Deals): placed under New Arrivals
  const promo = useMemo(() => {
    if (!header || settings?.categoriesBanner?.isVisible === false) return null;
    const curSlug = String(header.slug || "").trim().toLowerCase();
    const curName = String(header.name || "").trim().toLowerCase();
    const hit = (settings?.categoriesBanner?.banners || []).find((b) => {
      if (!b || !b.image || b.status === "inactive") return false;
      const target = String(b.headerCategoryId || "").trim().toLowerCase();
      if (!target || target === "all") return false;
      return target === headerId.toLowerCase() || target === curSlug || target === curName;
    });
    return hit ? { source: { uri: applyCloudinaryTransform(hit.image, IMAGE_PRESETS.BANNER) }, link: hit.buttonLink || hit.link || "" } : null;
  }, [header, headerId, settings?.categoriesBanner]);

  const onScroll = useCallback((e) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const bottom = contentOffset.y + layoutMeasurement.height;
    setScrollBottom((prev) => (Math.abs(bottom - prev) > 120 ? bottom : prev));
    if (contentSize.height - bottom < 350 && Date.now() - lastLoadMoreAt.current > 400) {
      lastLoadMoreAt.current = Date.now();
      setLoadMoreSignal((n) => n + 1);
    }
  }, []);

  const goBack = () => {
    if (router.canGoBack?.()) router.back();
    else router.navigate("/");
  };

  const tileW = Math.floor((width - 32 - 30) / 4); // main categories: 4 in a row
  const brandW = Math.floor((width - 32 - 40) / 5); // brands: 5 in a row
  const goHome = () => router.navigate("/");
  const showProducts = !!hasProducts || dealProducts.length > 0;
  const noContent = hasProducts !== null && mains.length === 0 && !showProducts;

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={goBack} hitSlop={10} style={styles.back} accessibilityLabel="Back">
          <ArrowLeft size={22} color="#0F172A" />
        </Pressable>
        <Pressable onPress={() => router.push("/search")} style={styles.search}>
          <Search size={18} color="#64748B" />
          <Text style={styles.searchText} numberOfLines={1}>{header ? `Search for ${String(header.name).toLowerCase()}` : "Search"}</Text>
        </Pressable>
      </View>

      {!all && !failed ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : failed || !header ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
          <Text style={{ fontFamily: fonts.medium, color: colors.slate600, textAlign: "center" }}>{failed ? "Could not load this page." : "This category is not available."}</Text>
          <Pressable onPress={() => (failed ? (clearApiCache(), setReload((n) => n + 1)) : goBack())} style={{ backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 }}>
            <Text style={{ fontFamily: fonts.semibold, color: "#fff" }}>{failed ? "Retry" : "Go back"}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollPositionContext.Provider value={{ bottom: scrollBottom }}>
          <ScrollView
            onScroll={onScroll}
            scrollEventThrottle={64}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); refreshEverything(); setTimeout(() => setRefreshing(false), 800); }} />}
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            {cmsBanners.length > 1 ? (
              <HeroCarousel fullWidth items={cmsBanners} onPressItem={(b) => handleBannerPress(b, { router })} />
            ) : single ? (
              <View style={{ marginTop: 12, paddingHorizontal: 16 }}>
                <SectionBanner source={single.source} onPress={() => handleBannerPress(single.link, { router })} />
              </View>
            ) : null}

            {hasProducts === null ? (
              <View style={{ paddingVertical: 60, alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : noContent ? (
              <EmptyBlock onHome={goHome} />
            ) : (
              <>
            {mains.length > 0 && (
              <View>
                <Text style={styles.sectionTitle}>{`Select your ${header?.name || "category"}`}</Text>
                <View style={styles.catGrid}>
                {mains.map((cat, i) => {
                  const img = cat.image || cat.icon;
                  return (
                    <Pressable key={idOf(cat)} onPress={() => openMain(cat)} style={{ width: tileW }} accessibilityLabel={cat.name}>
                      <View style={[styles.catTile, { height: Math.round(tileW * 0.72), backgroundColor: TILE_BG }]}>
                        {img ? (
                          <Image source={{ uri: applyCloudinaryTransform(img, IMAGE_PRESETS.CATEGORY_FILL) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
                        ) : (
                          <CategoryIcon iconId={cat.iconId} size={26} color="#475569" />
                        )}
                      </View>
                      <Text numberOfLines={2} style={styles.catName}>{cat.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
              </View>
            )}
            <BrandStrip headerId={headerId} cardW={brandW} />
            {showProducts ? (
              <>
            <DealsOfTheDay products={dealProducts} title={dealsTitle} />
            <DeferredSection key={`na-${reload}`} id={`header-new-${headerId}`} minHeight={320}>
              <NewArrivals latitude={currentLocation?.latitude} longitude={currentLocation?.longitude} headerId={headerId} />
            </DeferredSection>

            {promo && (
              <View style={{ marginHorizontal: 10, marginTop: 14 }}>
                <SectionBanner source={promo.source} onPress={() => promo.link && handleBannerPress({ link: promo.link }, { router })} />
              </View>
            )}

            <DeferredSection key={`fy-${reload}`} id={`header-grid-${headerId}`} minHeight={500}>
              <ForYouSection
                key={`${headerId}-${reload}`}
                headers={mains}
                scopeHeaderId={headerId}
                allLabel="All"
                latitude={currentLocation?.latitude}
                longitude={currentLocation?.longitude}
                loadMoreSignal={loadMoreSignal}
              />
            </DeferredSection>
              </>
            ) : (
              <EmptyBlock compact onHome={goHome} />
            )}
              </>
            )}
          </ScrollView>
        </ScrollPositionContext.Provider>
      )}
    </View>
  );
}

// shown when the header has no product (and, for the full version, no main category either)
function EmptyBlock({ onHome, compact }) {
  return (
    <View style={[styles.empty, compact && { paddingVertical: 36 }]}>
      <PackageOpen size={compact ? 40 : 56} color="#94A3B8" />
      <Text style={styles.emptyTitle}>No Products available</Text>
      <Text style={styles.emptySub}>Nothing is added here yet. Please check back soon.</Text>
      <Pressable onPress={onHome} style={styles.homeBtn} accessibilityLabel="Go to Home">
        <Text style={styles.homeBtnText}>Go to Home</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingVertical: 80, gap: 8 },
  emptyTitle: { marginTop: 6, fontFamily: fonts.bold, fontSize: 18, color: "#0F172A" },
  emptySub: { fontFamily: fonts.regular, fontSize: 13, color: "#64748B", textAlign: "center" },
  homeBtn: { marginTop: 14, backgroundColor: colors.primary, paddingHorizontal: 28, paddingVertical: 11, borderRadius: 12 },
  homeBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: "#fff" },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 8, backgroundColor: "#fff" },
  back: { width: 32, height: 40, alignItems: "center", justifyContent: "center" },
  search: { flex: 1, height: 44, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, backgroundColor: "#fff", paddingHorizontal: 14, borderWidth: 1, borderColor: "#E2E8F0", shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  searchText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: "#64748B" },
  catGrid: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 12, paddingHorizontal: 16 },
  sectionTitle: { paddingHorizontal: 16, marginTop: 16, marginBottom: 10, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: "#0F172A", letterSpacing: -0.3 },
  catTile: { width: "100%", borderRadius: 10, alignItems: "center", justifyContent: "center", padding: 3, overflow: "hidden" },
  catName: { marginTop: 5, fontFamily: fonts.medium, fontSize: 11, lineHeight: 13, color: "#0F172A", textAlign: "center" },
});

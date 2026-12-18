import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, RefreshControl, ActivityIndicator, Text, Pressable, useWindowDimensions } from "react-native";
import { Image } from "../../components/Img";
import { useRouter } from "../../navigation/router";
import MainHeader from "../../components/home/MainHeader";
import HeroCarousel from "../../components/home/HeroCarousel";
import GreetingSection from "../../components/home/GreetingSection";
import CuratedDeals from "../../components/home/CuratedDeals";
import BestSellingCategories from "../../components/home/BestSellingCategories";
import HeaderCategorySections from "../../components/home/HeaderCategorySections";
import NewArrivals from "../../components/home/NewArrivals";
import HeaderCategoryPage from "../../components/home/HeaderCategoryPage";
import ForYouSection from "../../components/home/ForYouSection";
import DeferredSection, { ScrollPositionContext } from "../../components/DeferredSection";
import { useSettings } from "../../settings/SettingsContext";
import { useLocation } from "../../location/LocationContext";
import { registerCategoriesDeliveryModes } from "../../utils/delivery";
import { handleBannerPress } from "../../utils/bannerLink";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { customerApi } from "../../api/customerApi";
import { useAuth } from "../../auth/AuthContext";
import useUnreadNotifications from "../../account/useUnreadNotifications";
import { clearApiCache } from "../../api/dedupe";
import { apiErrorMessage } from "../../api/client";
import { colors, fonts } from "../../theme";

const quickCommerceBanner = require("../../../assets/quick_commerce_banner.webp");
const ALL_CATEGORY = { id: "all", _id: "all", name: "All", slug: "all" };

// Home screen (web pages/Home.jsx, "All" tab). Header tabs, hero banners, then the sections.
export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const unreadCount = useUnreadNotifications();
  const { settings } = useSettings();
  const { currentLocation } = useLocation();
  const { height: screenH } = useWindowDimensions();
  const [allCategories, setAllCategories] = useState([]);
  const [scrollBottom, setScrollBottom] = useState(screenH);
  const [loadMoreSignal, setLoadMoreSignal] = useState(0);
  const lastLoadMoreAt = useRef(0);
  const scrollRef = useRef(null);
  const [heroConfig, setHeroConfig] = useState({ banners: { items: [] }, categoryIds: [] });
  const [headers, setHeaders] = useState([]);
  const [categoryMap, setCategoryMap] = useState({});
  const [subCategories, setSubCategories] = useState([]);
  const [active, setActive] = useState(ALL_CATEGORY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [heroRes, catRes] = await Promise.all([
        customerApi.getHeroConfig({ pageType: "home" }).catch(() => null),
        customerApi.getCategories(),
      ]);
      if (heroRes?.data?.success && heroRes.data.result) setHeroConfig(heroRes.data.result);
      const all = catRes?.data?.results || catRes?.data?.result || [];
      const cmap = {};
      all.forEach((c) => {
        if (c.type === "category") cmap[c._id] = c;
      });
      setAllCategories(all);
      registerCategoriesDeliveryModes(all);
      setCategoryMap(cmap);
      setSubCategories(all.filter((c) => c.type === "subcategory"));
      setHeaders(all.filter((c) => c.type === "header").map((c) => ({ ...c, id: c._id })));
    } catch (e) {
      setError(apiErrorMessage(e, "Could not load the home page."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tabs = useMemo(() => {
    const allHeader = headers.find((h) => String(h.slug || h.name).toLowerCase() === "all");
    const merged = allHeader ? { ...ALL_CATEGORY, ...allHeader, id: "all", _id: "all" } : ALL_CATEGORY;
    return [merged, ...headers.filter((h) => h !== allHeader)];
  }, [headers]);

  const homeBanners = useMemo(
    () => (heroConfig.banners?.items || []).filter((b) => b && b.imageUrl && b.status !== "inactive"),
    [heroConfig],
  );

  const mainCategories = useMemo(() => {
    const order = new Map(headers.map((h, i) => [String(h._id), i]));
    return Object.values(categoryMap)
      .sort((a, b) => {
        const pa = String(a.parentId?._id || a.parentId || "");
        const pb = String(b.parentId?._id || b.parentId || "");
        return (order.get(pa) ?? 1e9) - (order.get(pb) ?? 1e9) || Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || a.name.localeCompare(b.name);
      })
      .map((c) => ({ id: c._id, name: c.name, image: c.image || c.iconImage || "", slug: c.slug, rawCategory: c }));
  }, [headers, categoryMap]);

  const subcategoryMap = useMemo(() => {
    const map = {};
    allCategories.forEach((c) => {
      if (c.type === "subcategory") map[c._id] = c;
    });
    return map;
  }, [allCategories]);

  const firstName = String(user?.firstName || user?.name || "").trim().split(/\s+/)[0] || "Guest";
  const isAll = active._id === "all";

  const selectHeader = useCallback(
    (idOrSlug) => {
      const hit = tabs.find((t) => String(t._id) === String(idOrSlug) || String(t.slug) === String(idOrSlug));
      if (hit) setActive(hit);
    },
    [tabs],
  );
  const onBannerPress = (item) => handleBannerPress(item, { router, onSelectHeader: selectHeader });

  // categories banner (settings.categoriesBanner), same rule as the web Home page
  const categoriesBanner = useMemo(() => {
    const cfg = settings?.categoriesBanner;
    if (cfg?.isVisible === false) return null;
    const hit = (cfg?.banners || []).find((b) => {
      if (!b || !b.image) return false;
      const target = String(b.headerCategoryId || "").trim().toLowerCase();
      return !target || target === "all";
    });
    return {
      source: hit?.image ? { uri: applyCloudinaryTransform(hit.image, IMAGE_PRESETS.BANNER) } : quickCommerceBanner,
      link: hit?.buttonLink || hit?.link || "/category/all",
    };
  }, [settings]);

  const onScroll = useCallback(
    (e) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const bottom = contentOffset.y + layoutMeasurement.height;
      setScrollBottom((prev) => (Math.abs(bottom - prev) > 120 ? bottom : prev));
      // near the end of the page: the For You list loads its next page
      if (contentSize.height - bottom < 350 && Date.now() - lastLoadMoreAt.current > 400) {
        lastLoadMoreAt.current = Date.now();
        setLoadMoreSignal((n) => n + 1);
      }
    },
    [],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <MainHeader categories={tabs} activeCategory={active} onCategorySelect={(c) => setActive(c)} unreadCount={unreadCount} />
      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error && !headers.length ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
          <Text style={{ fontFamily: fonts.medium, color: colors.slate600, textAlign: "center" }}>{error}</Text>
          <Pressable onPress={() => { setLoading(true); clearApiCache(); load(); }} style={{ backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 }}>
            <Text style={{ fontFamily: fonts.semibold, color: "#fff" }}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollPositionContext.Provider value={{ bottom: scrollBottom }}>
        <ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEventThrottle={64}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); clearApiCache(); load(); }} />}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          {isAll && <HeroCarousel items={homeBanners} onPressItem={onBannerPress} />}
          {isAll && <GreetingSection categories={mainCategories} firstName={firstName} greetingConfig={heroConfig.greetingSection} />}
          {isAll && <CuratedDeals heroConfig={heroConfig} subCategories={subCategories} />}
          {isAll && (
            <DeferredSection id="home-top-deals" minHeight={300}>
              <BestSellingCategories allCategories={allCategories} />
            </DeferredSection>
          )}
          {isAll && (
            <DeferredSection id="home-header-products" minHeight={420}>
              <HeaderCategorySections latitude={currentLocation?.latitude} longitude={currentLocation?.longitude} heroConfig={heroConfig} onSelectHeader={selectHeader} />
            </DeferredSection>
          )}
          {isAll && (
            <DeferredSection id="home-new-arrivals" minHeight={320}>
              <NewArrivals latitude={currentLocation?.latitude} longitude={currentLocation?.longitude} />
            </DeferredSection>
          )}
          {isAll && categoriesBanner && (
            <Pressable
              onPress={() => handleBannerPress({ link: categoriesBanner.link }, { router, onSelectHeader: selectHeader })}
              style={{ marginHorizontal: 10, marginVertical: 8, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "rgba(241,245,249,0.8)", backgroundColor: "#fff" }}
            >
              <Image source={categoriesBanner.source} style={{ width: "100%", aspectRatio: 2.4, maxHeight: 220 }} contentFit="cover" />
            </Pressable>
          )}
          {isAll && (
            <DeferredSection id="home-for-you" minHeight={500}>
              <ForYouSection headers={tabs} latitude={currentLocation?.latitude} longitude={currentLocation?.longitude} loadMoreSignal={loadMoreSignal} />
            </DeferredSection>
          )}
          {!isAll && (
            <HeaderCategoryPage
              headerCategory={active}
              categoryMap={categoryMap}
              subcategoryMap={subcategoryMap}
              currentLocation={currentLocation}
              loadMoreSignal={loadMoreSignal}
              onSelectHeader={selectHeader}
              onScrollTo={(y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true })}
            />
          )}
        </ScrollView>
        </ScrollPositionContext.Provider>
      )}
    </View>
  );
}

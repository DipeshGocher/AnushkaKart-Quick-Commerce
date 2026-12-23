import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, RefreshControl, ActivityIndicator, Text, Pressable, useWindowDimensions } from "react-native";

import { useRouter } from "../../navigation/router";
import MainHeader from "../../components/home/MainHeader";
import HeroCarousel from "../../components/home/HeroCarousel";
import HomeHeaderTiles, { openHeaderPage } from "../../components/home/HomeHeaderTiles";
import DealsOfTheDay, { pickDealProducts } from "../../components/home/DealsOfTheDay";
import BrandMarquee from "../../components/home/BrandMarquee";
import CuratedDeals from "../../components/home/CuratedDeals";
import { SectionBanner } from "../../components/home/SectionBanner";
import NewArrivals, { resetNewArrivalsMemo } from "../../components/home/NewArrivals";
import ForYouSection, { resetForYouMemo } from "../../components/home/ForYouSection";
import useRefreshOnReturn from "../../utils/useRefreshOnReturn";
import DeferredSection, { ScrollPositionContext } from "../../components/DeferredSection";
import { useSettings } from "../../settings/SettingsContext";
import { useLocation } from "../../location/LocationContext";
import { registerCategoriesDeliveryModes } from "../../utils/delivery";
import { handleBannerPress } from "../../utils/bannerLink";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { customerApi } from "../../api/customerApi";
import useUnreadNotifications from "../../account/useUnreadNotifications";
import { clearApiCache } from "../../api/dedupe";
import { apiErrorMessage } from "../../api/client";
import { colors, fonts } from "../../theme";


// Home screen. The blue header ends at the search bar; then the banners, the header categories as tiles (a tap opens the
// page of that header category), Deals of the Day, Weekly Deals, New Arrivals, a banner and the "For You" product grid.
export default function HomeScreen() {
  const router = useRouter();
  const unreadCount = useUnreadNotifications();
  const { settings } = useSettings();
  const { currentLocation } = useLocation();
  const { height: screenH } = useWindowDimensions();
  const [scrollBottom, setScrollBottom] = useState(screenH);
  const [loadMoreSignal, setLoadMoreSignal] = useState(0);
  const lastLoadMoreAt = useRef(0);
  const [heroConfig, setHeroConfig] = useState({ banners: { items: [] }, categoryIds: [] });
  const [headers, setHeaders] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    setError("");
    try {
      const [heroRes, catRes] = await Promise.all([
        customerApi.getHeroConfig({ pageType: "home" }).catch(() => null),
        customerApi.getCategories(),
      ]);
      if (heroRes?.data?.success && heroRes.data.result) setHeroConfig(heroRes.data.result);
      const all = catRes?.data?.results || catRes?.data?.result || [];
      registerCategoriesDeliveryModes(all);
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

  // read everything again (deals, categories, New Arrivals, For You): used by pull-to-refresh and when the customer comes back
  const refreshAll = useCallback(() => {
    clearApiCache();
    resetNewArrivalsMemo();
    resetForYouMemo();
    setRefreshKey((n) => n + 1);
    load();
  }, [load]);
  useRefreshOnReturn(refreshAll);

  // the header categories (an old "All" header is not a page of its own)
  const tabs = useMemo(() => headers.filter((h) => String(h.slug || h.name).toLowerCase() !== "all"), [headers]);

  const homeBanners = useMemo(
    () => (heroConfig.banners?.items || []).filter((b) => b && b.imageUrl && b.status !== "inactive"),
    [heroConfig],
  );


  // deals the admin picked for the home page (Admin CMS > Page Content > Home Page > Deals of the Day)
  const dealProducts = useMemo(() => pickDealProducts({ selected: heroConfig.topDealsProductIds || [] }), [heroConfig]);
  const dealsTitle = (heroConfig.topDealsTitle || "").trim() || "Deals Of The Day";

  // a banner / link that points to a header category opens the page of that header
  const selectHeader = useCallback(
    (idOrSlug) => {
      const hit = tabs.find((t) => String(t._id) === String(idOrSlug) || String(t.slug) === String(idOrSlug));
      if (hit) openHeaderPage(router, hit);
    },
    [tabs, router],
  );
  const onBannerPress = (item) => handleBannerPress(item, { router, onSelectHeader: selectHeader });

  // categories banner (settings.categoriesBanner), same rule as the web Home page
  const categoriesBanner = useMemo(() => {
    const cfg = settings?.categoriesBanner;
    if (cfg?.isVisible === false) return null;
    const hit = (cfg?.banners || []).find((b) => {
      if (!b || !b.image || b.status === "inactive") return false;
      const target = String(b.headerCategoryId || "").trim().toLowerCase();
      return !target || target === "all";
    });
    // no banner added in Banner Manager -> nothing is shown (and no empty space)
    if (!hit?.image) return null;
    return {
      source: { uri: applyCloudinaryTransform(hit.image, IMAGE_PRESETS.BANNER) },
      link: hit.buttonLink || hit.link || "/category/all",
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
      <MainHeader categories={tabs} unreadCount={unreadCount} showTabs={false} />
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
          onScroll={onScroll}
          scrollEventThrottle={64}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); refreshAll(); }} />}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <HeroCarousel fullWidth items={homeBanners} onPressItem={onBannerPress} />
          <HomeHeaderTiles headers={tabs} />
          <DealsOfTheDay products={dealProducts} title={dealsTitle} />
          <BrandMarquee config={heroConfig.brandMarquee} />
          <CuratedDeals heroConfig={heroConfig} subCategories={subCategories} />
          <DeferredSection key={`na-${refreshKey}`} id="home-new-arrivals" minHeight={320}>
            <NewArrivals latitude={currentLocation?.latitude} longitude={currentLocation?.longitude} />
          </DeferredSection>
          {categoriesBanner && (
            <View style={{ marginHorizontal: 10, marginVertical: 8 }}>
              <SectionBanner source={categoriesBanner.source} onPress={() => handleBannerPress({ link: categoriesBanner.link }, { router, onSelectHeader: selectHeader })} />
            </View>
          )}
          <DeferredSection key={`fy-${refreshKey}`} id="home-for-you" minHeight={500}>
            <ForYouSection headers={tabs} latitude={currentLocation?.latitude} longitude={currentLocation?.longitude} loadMoreSignal={loadMoreSignal} />
          </DeferredSection>
        </ScrollView>
        </ScrollPositionContext.Provider>
      )}
    </View>
  );
}

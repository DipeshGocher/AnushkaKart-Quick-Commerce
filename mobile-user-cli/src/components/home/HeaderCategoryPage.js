import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, StyleSheet, Animated, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { Heart, ImageOff } from "lucide-react-native";
import { customerApi } from "../../api/customerApi";
import { useSettings } from "../../settings/SettingsContext";
import { useWishlist } from "../../cart/WishlistContext";
import { useOpenProduct } from "../../product/openProduct";
import ProductCard from "../ProductCard";
import CuratedDeals from "./CuratedDeals";
import { SectionBanner } from "./HeaderCategorySections";
import HeroCarousel from "./HeroCarousel";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { slugify } from "../../utils/slug";
import { getProductPriceInfo } from "../../utils/productUtils";
import { handleBannerPress } from "../../utils/bannerLink";
import { dealPriceView, pickTopDealProducts, shiftHex, CATEGORY_CARD_BG, CATEGORY_CARD_BORDER } from "../../utils/headerTheme";
import { fonts } from "../../theme";

const BANNERS = {
  grocery: require("../../../assets/banners/fresh_grocery_all_banner.jpg"),
  electronics: require("../../../assets/banners/electronics_all_banner.jpg"),
  mobiles: require("../../../assets/banners/mobiles_all_banner.jpg"),
  beauty: require("../../../assets/banners/beauty_all_banner.jpg"),
  fashion: require("../../../assets/banners/fashion_all_banner.jpg"),
  home: require("../../../assets/banners/home_all_banner.jpg"),
};

export const defaultBanner = (name = "", slug = "") => {
  const text = `${name} ${slug}`.toLowerCase();
  if (/grocer/i.test(text)) return BANNERS.grocery;
  if (/electr/i.test(text)) return BANNERS.electronics;
  if (/mobil|phone|smartphon/i.test(text)) return BANNERS.mobiles;
  if (/beaut|cosmetic|skin/i.test(text)) return BANNERS.beauty;
  if (/fashion|cloth|apparel|kid/i.test(text)) return BANNERS.fashion;
  if (/home|appliance|kitchen/i.test(text)) return BANNERS.home;
  return BANNERS.grocery;
};

const grad = (a, b, c) => ({ colors: [a, b, c] });
const getTopDealsTheme = (cat) => {
  if (cat?.headerColor) {
    const base = cat.headerColor;
    return { ...grad(shiftHex(base, 25), base, shiftHex(base, -25)), title: `Top deals on ${(cat?.name || "products").toLowerCase()}` };
  }
  const text = `${cat?.name || ""} ${cat?.slug || ""}`.toLowerCase();
  if (/grocer/i.test(text)) return { ...grad("#16a34a", "#15803d", "#14532d"), title: "Top deals on groceries" };
  if (/beaut|skin|cosmetic/i.test(text)) return { ...grad("#fb7185", "#f43f5e", "#e11d48"), title: "Top deals on beauty" };
  if (/electr|tech/i.test(text)) return { ...grad("#3b82f6", "#2563eb", "#1d4ed8"), title: "Upcoming deals on tech" };
  if (/mobil|phone|smartphon/i.test(text)) return { ...grad("#0284c7", "#0369a1", "#075985"), title: "Top deals on mobiles" };
  if (/home|appliance|kitchen/i.test(text)) return { ...grad("#f59e0b", "#d97706", "#b45309"), title: "Top deals on appliances" };
  if (/fashion|cloth|apparel/i.test(text)) return { ...grad("#a855f7", "#9333ea", "#7e22ce"), title: "Top deals on fashion" };
  const base = "#2563eb";
  const name = cat?.name || "products";
  return { ...grad(shiftHex(base, 32), base, shiftHex(base, -35)), title: `Top deals on ${name.toLowerCase()}` };
};

const productsCache = new Map();
const heroConfigCache = new Map();
const cacheKey = (hId, loc) => `${hId}:${Number.isFinite(loc?.latitude) ? loc.latitude.toFixed(4) : "no"}:${Number.isFinite(loc?.longitude) ? loc.longitude.toFixed(4) : "no"}`;
const PAGE_SIZE = 20;

// Page of one header tab (web components/home/HeaderCategoryPageView.jsx): banner, Top categories, sub-categories,
// curated deals, Top deals, promo banner, Recommended Items (all products of the header).
export default function HeaderCategoryPage({ headerCategory, categoryMap, subcategoryMap, currentLocation, loadMoreSignal, onSelectHeader, onScrollTo }) {
  const rootY = useRef(0);
  const topDealsY = useRef(0);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { settings } = useSettings();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const openProduct = useOpenProduct();

  const headerId = String(headerCategory?._id || headerCategory?.id || "");
  const reqId = useRef(0);
  const [products, setProducts] = useState(() => productsCache.get(cacheKey(headerId, currentLocation)) || []);
  const [loading, setLoading] = useState(() => !productsCache.has(cacheKey(headerId, currentLocation)));
  const [heroConfig, setHeroConfig] = useState(() => heroConfigCache.get(headerId) || null);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const scrollX = useRef(new Animated.Value(0)).current;
  const [canScroll, setCanScroll] = useState(false);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [headerId]);
  useEffect(() => {
    if (loadMoreSignal) setVisible((v) => v + PAGE_SIZE);
  }, [loadMoreSignal]);

  // hero / top deals config of this page (Admin CMS)
  useEffect(() => {
    if (!headerId) return;
    let alive = true;
    if (heroConfigCache.has(headerId)) {
      setHeroConfig(heroConfigCache.get(headerId));
      return;
    }
    setHeroConfig(null);
    customerApi
      .getHeroConfig({ pageType: "header", headerId })
      .then((res) => {
        if (!alive) return;
        const data = res?.data?.result || res?.data || res;
        if (data) {
          heroConfigCache.set(headerId, data);
          setHeroConfig(data);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [headerId]);

  // all products of this header
  useEffect(() => {
    if (!headerId) return;
    const key = cacheKey(headerId, currentLocation);
    const cached = productsCache.get(key);
    if (cached && cached.length > 0) {
      setProducts(cached);
      setLoading(false);
    } else {
      setProducts([]);
      setLoading(true);
    }
    const myReq = ++reqId.current;
    (async () => {
      try {
        const params = { headerId, limit: 120, allProducts: "true" };
        if (Number.isFinite(currentLocation?.latitude) && Number.isFinite(currentLocation?.longitude)) {
          params.lat = currentLocation.latitude;
          params.lng = currentLocation.longitude;
        }
        const res = await customerApi.getProducts(params);
        if (reqId.current !== myReq) return; // an older request must not overwrite a newer one
        const data = res?.data || res;
        const r = data?.result;
        const items = Array.isArray(data?.results)
          ? data.results
          : Array.isArray(r?.items)
          ? r.items
          : Array.isArray(r?.products)
          ? r.products
          : Array.isArray(r)
          ? r
          : Array.isArray(data?.products)
          ? data.products
          : Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data)
          ? data
          : [];
        productsCache.set(key, items);
        setProducts(items);
      } catch {
        if (reqId.current === myReq && !productsCache.has(key)) setProducts([]);
      } finally {
        if (reqId.current === myReq) setLoading(false);
      }
    })();
  }, [headerId, currentLocation?.latitude, currentLocation?.longitude]);

  const dealsTheme = useMemo(() => getTopDealsTheme(headerCategory), [headerCategory]);

  const mainCategories = useMemo(() => {
    if (!headerId) return [];
    return Object.values(categoryMap || {})
      .filter((c) => c.type === "category" && String(c.parentId?._id || c.parentId || c.headerId?._id || c.headerId) === headerId)
      .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || a.name.localeCompare(b.name));
  }, [categoryMap, headerId]);

  const subCategories = useMemo(() => {
    if (!headerId) return [];
    const mainIds = new Set(mainCategories.map((m) => String(m._id || m.id)));
    const subs = Object.values(subcategoryMap || {});
    const matched = subs
      .filter((s) => mainIds.has(String(s.parentId?._id || s.parentId || "")) || String(s.headerId?._id || s.headerId || "") === headerId)
      .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || a.name.localeCompare(b.name));
    if (matched.length > 0) return matched;
    const productSubIds = new Set(products.map((p) => String(p.subcategoryId?._id || p.subcategoryId || "")).filter(Boolean));
    const fromProds = subs.filter((s) => productSubIds.has(String(s._id || s.id)));
    if (fromProds.length > 0) return fromProds;
    const word = (headerCategory?.name || "").toLowerCase().slice(0, 4);
    return subs.filter((s) => `${s.name || ""} ${s.slug || ""}`.toLowerCase().includes(word)).slice(0, 16);
  }, [subcategoryMap, mainCategories, products, headerId, headerCategory]);

  const subImageFallback = useMemo(() => {
    const map = {};
    products.forEach((p) => {
      const subId = String(p.subcategoryId?._id || p.subcategoryId || "");
      if (subId && !map[subId]) {
        const img = p.mainImage || p.image || p.variants?.[0]?.images?.[0];
        if (img) map[subId] = img;
      }
    });
    return map;
  }, [products]);

  const topDealsProducts = useMemo(() => {
    const selected = heroConfig?.topDealsProductIds?.length
      ? heroConfig.topDealsProductIds
      : settings?.categoryTopDeals?.[headerCategory?.slug]?.productIds || settings?.categoryTopDeals?.[headerId]?.productIds || [];
    return pickTopDealProducts({ products, selected });
  }, [products, heroConfig, settings?.categoryTopDeals, headerCategory, headerId]);

  const topDealsTitle = useMemo(() => {
    if (heroConfig?.topDealsTitle?.trim()) return heroConfig.topDealsTitle.trim();
    const slugKey = headerCategory?.slug || "";
    if (settings?.categoryTopDeals?.[slugKey]?.title?.trim()) return settings.categoryTopDeals[slugKey].title.trim();
    if (settings?.categoryTopDeals?.[headerId]?.title?.trim()) return settings.categoryTopDeals[headerId].title.trim();
    return dealsTheme.title;
  }, [heroConfig, settings?.categoryTopDeals, headerCategory, headerId, dealsTheme.title]);

  const subGridItems = useMemo(() => {
    if (!subCategories.length) return [];
    const items = [...subCategories];
    if (topDealsProducts.length > 0) items.splice(1, 0, { _id: "__top_deals_card__", isTopDealsPromo: true, name: "Top deals" });
    return items;
  }, [subCategories, topDealsProducts.length]);

  // the banners of the page, in the order the admin set them (Banner Manager)
  const cmsBanners = useMemo(() => (heroConfig?.banners?.items || []).filter((b) => b && b.imageUrl && b.status !== "inactive"), [heroConfig]);
  // one banner: the CMS one, else the default picture of the category
  const banner = useMemo(() => {
    const cms = cmsBanners;
    if (cms.length > 0) return { source: { uri: applyCloudinaryTransform(cms[0].imageUrl, IMAGE_PRESETS.BANNER) }, link: cms[0] };
    return { source: defaultBanner(headerCategory?.name, headerCategory?.slug), link: null };
  }, [cmsBanners, headerCategory]);

  // promo banner of Layout & Branding aimed at this category
  const promoBanner = useMemo(() => {
    if (settings?.categoriesBanner?.isVisible === false) return null;
    const curId = String(headerCategory?._id || headerCategory?.id || headerId || "").trim().toLowerCase();
    const curSlug = String(headerCategory?.slug || "").trim().toLowerCase();
    const curName = String(headerCategory?.name || "").trim().toLowerCase();
    return (
      (settings?.categoriesBanner?.banners || []).find((b) => {
        if (!b || !b.image || b.status === "inactive") return false;
        const target = String(b.headerCategoryId || "").trim().toLowerCase();
        if (!target || target === "all") return false;
        return target === curId || target === curSlug || target === curName;
      }) || null
    );
  }, [settings?.categoriesBanner, headerCategory, headerId]);

  const hSlug = headerCategory?.slug || slugify(headerCategory?.name || "");
  const openMain = (cat) => {
    const mSlug = cat.slug || slugify(cat.name || "");
    if (hSlug && mSlug) router.push({ pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug } });
  };
  const openSub = (sub) => {
    const pId = String(sub.parentId?._id || sub.parentId || "");
    const parentMain = (categoryMap || {})[pId] || mainCategories.find((m) => String(m._id || m.id) === pId);
    const mSlug = parentMain ? parentMain.slug || slugify(parentMain.name || "") : "";
    const sSlug = sub.slug || slugify(sub.name || "");
    if (hSlug && mSlug && sSlug) router.push({ pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug, sub: sSlug } });
    else if (sSlug) router.push({ pathname: "/category/sub/[sub]", params: { sub: sSlug, subcategoryId: String(sub._id || sub.id) } });
  };

  // layout numbers (web: auto-cols calc((100vw-72px)/4.5), gap 10 ; sub tiles calc((100vw-64px)/5))
  const catW = (width - 72) / 4.5;
  const subW = (width - 64) / 5;
  const isTwoRows = mainCategories.length >= 8;
  const catCols = useMemo(() => {
    const cols = [];
    const step = isTwoRows ? 2 : 1;
    // grid-flow-col with 2 rows fills column by column
    for (let i = 0; i < mainCategories.length; i += step) cols.push(mainCategories.slice(i, i + step));
    return cols;
  }, [mainCategories, isTwoRows]);
  const subCols = useMemo(() => {
    const cols = [];
    for (let i = 0; i < subGridItems.length; i += 2) cols.push(subGridItems.slice(i, i + 2));
    return cols;
  }, [subGridItems]);
  const catContentW = catCols.length * catW + Math.max(0, catCols.length - 1) * 10 + 32;
  const maxScroll = Math.max(1, catContentW - width);

  const shown = products.slice(0, visible);
  const rows = [];
  for (let i = 0; i < shown.length; i += 2) rows.push(shown.slice(i, i + 2));

  const tdTextColor = heroConfig?.topDealsTextColor?.trim() || "#ffffff";
  const tdPriceColor = heroConfig?.topDealsPriceColor?.trim() || "#ffffff";
  const tdNameColor = heroConfig?.topDealsProductNameColor?.trim() || heroConfig?.topDealsTextColor?.trim() || "#ffffff";
  const tdBg = heroConfig?.topDealsBgColor?.trim();

  return (
    <View style={{ width: "100%", paddingBottom: 80 }} onLayout={(e) => (rootY.current = e.nativeEvent.layout.y)}>
      {cmsBanners.length > 1 ? (
        <HeroCarousel items={cmsBanners} onPressItem={(b) => handleBannerPress(b, { router, onSelectHeader })} />
      ) : (
        <View style={{ marginTop: 12, marginBottom: 4, paddingHorizontal: 10 }}>
          <SectionBanner source={banner.source} onPress={() => banner.link && handleBannerPress(banner.link, { router, onSelectHeader })} />
        </View>
      )}

      {mainCategories.length > 0 && (
        <View style={{ marginTop: 8, marginBottom: 8 }}>
          <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
            <Text style={styles.sectionTitle}>Top categories</Text>
          </View>
          <Animated.ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
            onContentSizeChange={(w) => setCanScroll(w - width > 2)}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
            scrollEventThrottle={16}
          >
            {catCols.map((col, i) => (
              <View key={i} style={{ width: catW, gap: 12 }}>
                {col.map((cat) => {
                  const catId = cat._id || cat.id;
                  const imageSrc = cat.image || cat.icon || "https://cdn-icons-png.flaticon.com/128/2321/2321831.png";
                  return (
                    <Pressable key={catId} onPress={() => openMain(cat)} style={{ alignItems: "center" }}>
                      <View style={styles.catTile}>
                        <Image source={{ uri: applyCloudinaryTransform(imageSrc, IMAGE_PRESETS.CATEGORY_FILL) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
                      </View>
                      <Text numberOfLines={2} style={styles.catName}>
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </Animated.ScrollView>
          {canScroll && (
            <View style={styles.pillTrack}>
              <Animated.View style={[styles.pillThumb, { transform: [{ translateX: scrollX.interpolate({ inputRange: [0, maxScroll], outputRange: [0, 26], extrapolate: "clamp" }) }] }]} />
            </View>
          )}
        </View>
      )}

      {subGridItems.length > 0 && (
        <View style={{ marginTop: 4, marginBottom: 8 }}>
          <View style={{ marginHorizontal: 16, marginBottom: 14, height: 1, backgroundColor: "rgba(226,232,240,0.6)" }} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 4, gap: 10 }}>
            {subCols.map((col, i) => (
              <View key={i} style={{ width: subW, gap: 10 }}>
                {col.map((sub) => {
                  if (sub.isTopDealsPromo) {
                    return (
                      <Pressable key="__top_deals_promo__" onPress={() => onScrollTo?.(rootY.current + topDealsY.current)} style={{ alignItems: "center" }}>
                        <LinearGradient colors={["#2563eb", "#1d4ed8"]} style={styles.promoTile}>
                          <Text style={styles.promoMin}>MIN.</Text>
                          <Text style={styles.promoPct}>70%</Text>
                          <Text style={styles.promoOff}>OFF</Text>
                        </LinearGradient>
                        <Text numberOfLines={1} style={styles.subName}>
                          Top deals
                        </Text>
                      </Pressable>
                    );
                  }
                  const subId = sub._id || sub.id;
                  const imageSrc = sub.image || sub.icon || subImageFallback[String(subId)] || "https://cdn-icons-png.flaticon.com/128/2321/2321831.png";
                  return (
                    <Pressable key={subId} onPress={() => openSub(sub)} style={{ alignItems: "center" }}>
                      <View style={styles.subTile}>
                        <Image source={{ uri: applyCloudinaryTransform(imageSrc, IMAGE_PRESETS.CATEGORY_TILE) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
                      </View>
                      <Text numberOfLines={1} style={styles.subName}>
                        {sub.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      <CuratedDeals pageType="header" headerCategory={headerCategory} heroConfig={heroConfig} subCategories={subCategories} />

      {topDealsProducts.length > 0 && (
        <LinearGradient colors={tdBg ? [tdBg, tdBg] : dealsTheme.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.topDeals} onLayout={(e) => (topDealsY.current = e.nativeEvent.layout.y)}>
          <View style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
            <Text style={[styles.topDealsTitle, { color: tdTextColor }]}>{topDealsTitle}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>
              {topDealsProducts.map((product) => {
                const id = product.id || product._id;
                const { currentPrice, originalPrice, hasDiscount, discountPercent } = dealPriceView(product, getProductPriceInfo);
                const image = product.mainImage || product.image || product.variants?.[0]?.images?.[0];
                const wish = isInWishlist(id);
                return (
                  <Pressable key={`topdeal-${id}`} onPress={() => openProduct(product)} style={{ width: 124, alignItems: "center" }}>
                    <View style={styles.tdImg}>
                      <Pressable onPress={() => toggleWishlist(product)} hitSlop={8} style={styles.tdHeart} accessibilityLabel="Wishlist">
                        <Heart size={11} color={wish ? "#EF4444" : "#94A3B8"} fill={wish ? "#EF4444" : "none"} />
                      </Pressable>
                      {image ? (
                        <Image source={{ uri: applyCloudinaryTransform(image, IMAGE_PRESETS.PRODUCT_THUMB) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
                      ) : (
                        <ImageOff size={26} color="#CBD5E1" />
                      )}
                    </View>
                    <View style={{ width: "100%", alignItems: "center", marginTop: 6, paddingHorizontal: 2 }}>
                      <Text numberOfLines={1} style={[styles.tdName, { color: tdNameColor }]}>
                        {product.name}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 4, flexWrap: "wrap" }}>
                        <Text style={[styles.tdPrice, { color: tdPriceColor }]}>{`₹${currentPrice}`}</Text>
                        {hasDiscount && <Text style={[styles.tdMrp, { color: tdPriceColor }]}>{`₹${originalPrice}`}</Text>}
                        {discountPercent > 0 && <Text style={styles.tdOff}>{`${discountPercent}% off`}</Text>}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </LinearGradient>
      )}

      {promoBanner && (
        <View style={{ marginVertical: 10, paddingHorizontal: 12 }}>
          <SectionBanner
            source={{ uri: applyCloudinaryTransform(promoBanner.image, IMAGE_PRESETS.BANNER) }}
            onPress={() => handleBannerPress({ link: promoBanner.buttonLink || promoBanner.link }, { router, onSelectHeader })}
          />
        </View>
      )}

      <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
        <Text style={{ fontSize: 20, fontFamily: fonts.black, color: "#0F172A", letterSpacing: -0.3 }}>Recommended Items</Text>
        <Text style={{ fontSize: 13, fontFamily: fonts.medium, color: "#64748B", marginTop: 4 }}>According to Your interest</Text>
      </View>

      {loading ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 12, gap: 12, paddingBottom: 64 }}>
          {[...Array(6)].map((_, i) => (
            <View key={i} style={{ width: "47%", gap: 8 }}>
              <View style={{ aspectRatio: 4 / 4.5, backgroundColor: "#E2E8F0", borderRadius: 16 }} />
              <View style={{ height: 14, width: "75%", backgroundColor: "#E2E8F0", borderRadius: 6 }} />
              <View style={{ height: 16, width: "50%", backgroundColor: "#E2E8F0", borderRadius: 6 }} />
            </View>
          ))}
        </View>
      ) : products.length === 0 ? (
        <View style={styles.empty}>
          <ImageOff size={38} color="#CBD5E1" />
          <Text style={{ fontSize: 16, fontFamily: fonts.bold, color: "#1E293B", marginTop: 8 }}>No Products Found</Text>
          <Text style={{ fontSize: 12, fontFamily: fonts.regular, color: "#64748B", marginTop: 4, textAlign: "center", maxWidth: 280 }}>No products available for the selected category filters.</Text>
        </View>
      ) : (
        <View style={{ paddingHorizontal: 14, rowGap: 16, paddingBottom: 96 }}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 17, fontFamily: fonts.bold, color: "#0F172A", letterSpacing: -0.3 },
  catTile: { width: "100%", aspectRatio: 1, padding: 4, borderRadius: 16, backgroundColor: CATEGORY_CARD_BG, borderWidth: 1, borderColor: CATEGORY_CARD_BORDER, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  catName: { marginTop: 6, fontSize: 11, lineHeight: 14, fontFamily: fonts.semibold, color: "#0a2540", textAlign: "center", width: "100%", letterSpacing: -0.2 },
  pillTrack: { width: 44, height: 4, backgroundColor: "rgba(226,232,240,0.9)", borderRadius: 2, alignSelf: "center", marginTop: 12, overflow: "hidden" },
  pillThumb: { height: "100%", width: 18, backgroundColor: "#94A3B8", borderRadius: 2 },
  subTile: { width: "100%", aspectRatio: 1, borderRadius: 16, backgroundColor: "#fffdf8", borderWidth: 1, borderColor: "rgba(253,230,138,0.5)", borderBottomWidth: 3.5, borderBottomColor: "#f59e0b", padding: 6, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  subName: { marginTop: 4, fontSize: 11, lineHeight: 14, fontFamily: fonts.semibold, color: "#1E293B", textAlign: "center", width: "100%", letterSpacing: -0.2 },
  promoTile: { width: "100%", aspectRatio: 1, borderRadius: 16, borderWidth: 1, borderColor: "rgba(96,165,250,0.4)", borderBottomWidth: 3.5, borderBottomColor: "#f59e0b", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  promoMin: { fontSize: 7.5, fontFamily: fonts.black, color: "rgba(255,255,255,0.9)", letterSpacing: -0.2 },
  promoPct: { fontSize: 16, fontFamily: fonts.black, color: "#fff", letterSpacing: -0.8, marginVertical: 2 },
  promoOff: { fontSize: 8.5, fontFamily: fonts.extrabold, color: "#fff", letterSpacing: -0.2 },
  topDeals: { width: "100%", marginVertical: 12, overflow: "hidden" },
  topDealsTitle: { fontSize: 17, fontFamily: fonts.black, letterSpacing: -0.3, paddingBottom: 12, paddingHorizontal: 2, textTransform: "capitalize" },
  tdImg: { width: "100%", aspectRatio: 1, backgroundColor: "#fff", borderRadius: 16, padding: 12, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  tdHeart: { position: "absolute", top: 6, right: 6, zIndex: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" },
  tdName: { fontSize: 11.5, fontFamily: fonts.bold, width: "100%", textAlign: "center" },
  tdPrice: { fontSize: 11.5, fontFamily: fonts.black },
  tdMrp: { fontSize: 9.5, fontFamily: fonts.regular, textDecorationLine: "line-through", opacity: 0.75 },
  tdOff: { fontSize: 9, fontFamily: fonts.black, color: "#fde047" },
  empty: { marginHorizontal: 12, marginVertical: 24, padding: 32, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center" },
});

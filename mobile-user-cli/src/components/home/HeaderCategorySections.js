import { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, Pressable, StyleSheet, ScrollView, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { ImageOff, Package } from "lucide-react-native";
import { customerApi } from "../../api/customerApi";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { getProductPriceInfo, getProductVariantText, formatPrice } from "../../utils/productUtils";
import { useOpenProduct } from "../../product/openProduct";
import { handleBannerPress } from "../../utils/bannerLink";
import { fonts } from "../../theme";

// Default banners of the "All" page sections (web assets/banners/*_all_banner.jpg)
const BANNERS = {
  grocery: require("../../../assets/banners/fresh_grocery_all_banner.jpg"),
  electronics: require("../../../assets/banners/electronics_all_banner.jpg"),
  mobiles: require("../../../assets/banners/mobiles_all_banner.jpg"),
  beauty: require("../../../assets/banners/beauty_all_banner.jpg"),
  fashion: require("../../../assets/banners/fashion_all_banner.jpg"),
  home: require("../../../assets/banners/home_all_banner.jpg"),
};

const DEFAULT_GRADIENT = ["#ffffff", "#EEF2F6", "#EEF2F6", "#ffffff"];
const pastel = (hex) => {
  if (!hex || typeof hex !== "string") return DEFAULT_GRADIENT;
  const c = hex.replace("#", "").trim();
  if (c.length !== 6 && c.length !== 3) return DEFAULT_GRADIENT;
  const r = parseInt(c.length === 3 ? c[0] + c[0] : c.substring(0, 2), 16);
  const g = parseInt(c.length === 3 ? c[1] + c[1] : c.substring(2, 4), 16);
  const b = parseInt(c.length === 3 ? c[2] + c[2] : c.substring(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return DEFAULT_GRADIENT;
  const mix = `rgb(${Math.round(255 * 0.86 + r * 0.14)}, ${Math.round(255 * 0.86 + g * 0.14)}, ${Math.round(255 * 0.86 + b * 0.14)})`;
  return ["#ffffff", mix, mix, "#ffffff"];
};
const simple = (mid) => ["#ffffff", mid, mid, "#ffffff"];

// same name rules as getHeaderCategoryConfig: these categories have a built-in section picture
const NAMED_SECTION_PICTURE = /grocer|electr|mobil|phone|smartphon|beaut|cosmetic|skin|fashion|cloth|apparel|home|appliance|kitchen/i;

export function getHeaderCategoryConfig(headerName = "", headerSlug = "", headerColor = "", cmsBanner = null) {
  const text = `${headerName} ${headerSlug}`.toLowerCase();
  if (/grocer/i.test(text)) return { color: "#15803d", gradient: ["#ffffff", "#dcfce7", "#d0f7dc", "#dcfce7", "#ffffff"], locations: [0, 0.12, 0.5, 0.88, 1], banner: BANNERS.grocery };
  if (/electr/i.test(text)) return { color: "#7c3aed", gradient: simple("#E9D4FD"), banner: BANNERS.electronics };
  if (/mobil|phone|smartphon/i.test(text)) return { color: "#0284c7", gradient: simple("#D6EEFE"), banner: BANNERS.mobiles };
  if (/beaut|cosmetic|skin/i.test(text)) return { color: "#db2777", gradient: simple("#FCD9E0"), banner: BANNERS.beauty };
  if (/fashion|cloth|apparel/i.test(text)) return { color: "#9333ea", gradient: simple("#EBD8FA"), banner: BANNERS.fashion };
  if (/home|appliance|kitchen/i.test(text)) return { color: "#d97706", gradient: simple("#F4ECE1"), banner: BANNERS.home };
  const dynamicColor = headerColor || "#2563eb";
  return { color: dynamicColor, gradient: pastel(dynamicColor), banner: cmsBanner ? { uri: cmsBanner } : null };
}

// One banner of a section (web ExperienceBannerCarousel, single banner, full width, no dots).
export function SectionBanner({ source, onPress, width }) {
  const [ratio, setRatio] = useState(2.4);
  return (
    <Pressable onPress={onPress} style={[styles.banner, width ? { width } : null, { aspectRatio: ratio }]}>
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        onLoad={(e) => {
          const w = e?.source?.width;
          const h = e?.source?.height;
          if (w && h) setRatio(w / h);
        }}
      />
    </Pressable>
  );
}

const CACHE_MS = 120000;
let memoryCache = null;
let memoryCacheTime = 0;

export default function HeaderCategorySections({ latitude, longitude, heroConfig, onSelectHeader }) {
  const router = useRouter();
  const openProduct = useOpenProduct();
  const [sections, setSections] = useState(memoryCache || []);
  const [loading, setLoading] = useState(!memoryCache);
  const [retry, setRetry] = useState(0);
  const { width: windowWidth } = useWindowDimensions();

  useEffect(() => {
    let cancelled = false;
    if (memoryCache && memoryCache.length > 0 && Date.now() - memoryCacheTime < CACHE_MS) {
      setLoading(false);
      return;
    }
    (async () => {
      if (!memoryCache) setLoading(true);
      try {
        const params = { limit: 16 };
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          params.lat = latitude;
          params.lng = longitude;
        }
        const res = await customerApi.getHeaderProducts(params);
        const data = res?.data || res;
        const items = Array.isArray(data?.results) ? data.results : Array.isArray(data?.result) ? data.result : Array.isArray(data) ? data : [];
        if (cancelled) return;
        const valid = items.filter((s) => s?.header).map((s) => ({ ...s, products: Array.isArray(s.products) ? s.products.slice(0, 16) : [] }));
        if (valid.length > 0) {
          memoryCache = valid;
          memoryCacheTime = Date.now();
        } else if (retry < 2) setTimeout(() => !cancelled && setRetry((n) => n + 1), 3000);
        setSections(valid);
      } catch {
        if (!cancelled) {
          setSections([]);
          if (retry < 2) setTimeout(() => !cancelled && setRetry((n) => n + 1), 3000);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, retry]);

  const renderProduct = useCallback(
    ({ item: product }) => {
      const { currentPrice, originalPrice, hasDiscount, discountPercent } = getProductPriceInfo(product);
      const variantText = getProductVariantText(product);
      const image = product.image || product.mainImage || product.variants?.[0]?.images?.[0];
      return (
        <Pressable onPress={() => openProduct(product)} style={styles.pCard}>
          <View style={styles.pImg}>
            {image ? (
              <Image source={{ uri: applyCloudinaryTransform(image, IMAGE_PRESETS.PRODUCT_THUMB) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
            ) : (
              <ImageOff size={28} color="#CBD5E1" />
            )}
          </View>
          <View style={{ marginTop: 6, paddingHorizontal: 2 }}>
            <Text numberOfLines={1} style={styles.pName}>{product.name}</Text>
            <Text numberOfLines={1} style={styles.pVariant}>{variantText}</Text>
            <View style={styles.pPriceRow}>
              {hasDiscount ? (
                <>
                  <Text style={styles.pPrice}>{formatPrice(currentPrice)}</Text>
                  <Text style={styles.pMrp}>{formatPrice(originalPrice)}</Text>
                  <Text style={styles.pOff}>{`${discountPercent}% off`}</Text>
                </>
              ) : (
                <Text style={styles.pPrice}>{formatPrice(originalPrice || currentPrice)}</Text>
              )}
            </View>
          </View>
        </Pressable>
      );
    },
    [openProduct],
  );

  if (loading && sections.length === 0) {
    return (
      <View style={{ marginTop: 16, gap: 24 }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ paddingVertical: 24, paddingHorizontal: 16 }}>
            <View style={{ height: 20, width: 128, backgroundColor: "rgba(226,232,240,0.8)", borderRadius: 4, marginBottom: 14 }} />
            <View style={{ height: 128, borderRadius: 16, backgroundColor: "rgba(226,232,240,0.7)", marginBottom: 12 }} />
            <View style={{ flexDirection: "row", gap: 12 }}>
              {[0, 1, 2].map((p) => (
                <View key={p} style={{ width: 140, height: 176, backgroundColor: "#fff", borderRadius: 16 }} />
              ))}
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (sections.length === 0) return null;

  return (
    <View style={{ marginTop: 8 }}>
      {sections.map((section) => {
        const header = section.header;
        const products = (section.products || []).slice(0, 16);
        const headerId = header?._id || header?.id;
        const headerName = header?.name || "Category";
        const config = getHeaderCategoryConfig(headerName, header?.slug || "", header?.headerColor || "", header?.banner || null);

        const custom = (heroConfig?.categorySectionBanners || []).find((cs) => String(cs.headerId) === String(headerId));
        const customList = Array.isArray(custom?.banners) ? custom.banners : [];
        // own pictures set in Banner Manager (one or many); several scroll sideways
        const ownPictures = customList.filter((b) => b && b.imageUrl && b.imageUrl !== "default" && b.status !== "inactive");
        const activeCms = (Array.isArray(header?.banners) ? header.banners : []).filter((b) => b && b.imageUrl && b.imageUrl !== "default" && b.status !== "inactive");
        let banners = []; // [{ source, link }]
        // Banner Manager > Home page > Category sections ("default" = the admin only hid / kept the built-in picture)
        const hasOwnPicture = ownPictures.length > 0;
        const allHidden = customList.length > 0 && customList.every((b) => b && b.status === "inactive");
        // categories with a built-in picture (Grocery, Electronics, Mobiles…) use it until the admin sets their own
        const hasBuiltInPicture = NAMED_SECTION_PICTURE.test(`${headerName} ${header?.slug || ""}`) && !!config.banner;
        if (hasOwnPicture)
          banners = ownPictures.map((b) => ({ source: { uri: b.imageUrl }, link: { linkType: b.linkType || "header", linkValue: b.linkValue || headerId, buttonLink: b.buttonLink || "" } }));
        else if (allHidden) banners = [];
        else if (hasBuiltInPicture) banners = [{ source: config.banner, link: { linkType: "header", linkValue: headerId } }];
        else if (activeCms.length > 0)
          banners = [{ source: { uri: activeCms[0].imageUrl }, link: { ...activeCms[0], linkType: activeCms[0].linkType || "header", linkValue: activeCms[0].linkValue || headerId } }];
        else if (header?.banner) banners = [{ source: { uri: header.banner }, link: { linkType: "header", linkValue: headerId } }];
        else if (config.banner) banners = [{ source: config.banner, link: { linkType: "header", linkValue: headerId } }];
        banners = banners.map((b) => (b.source?.uri ? { ...b, source: { uri: applyCloudinaryTransform(b.source.uri, IMAGE_PRESETS.BANNER) } } : b));

        return (
          <LinearGradient key={headerId || headerName} colors={config.gradient} locations={config.locations || [0, 0.14, 0.86, 1]} style={styles.section}>
            <View style={styles.titleRow}>
              <View style={[styles.titleBar, { backgroundColor: config.color }]} />
              <Text style={styles.heading}>{headerName}</Text>
            </View>

            {banners.length === 1 ? (
              <View style={{ marginBottom: 14 }}>
                <SectionBanner source={banners[0].source} onPress={() => handleBannerPress(banners[0].link, { router, onSelectHeader })} />
              </View>
            ) : banners.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 10, alignItems: "flex-start" }} style={{ marginBottom: 14 }}>
                {banners.map((b, i) => (
                  <SectionBanner key={i} width={Math.round(windowWidth * 0.84)} source={b.source} onPress={() => handleBannerPress(b.link, { router, onSelectHeader })} />
                ))}
              </ScrollView>
            ) : null /* no banner for this section: nothing is shown (no placeholder for customers) */}

            {products.length > 0 ? (
              <FlatList
                data={products}
                horizontal
                showsHorizontalScrollIndicator={false}
                keyExtractor={(p) => String(p._id || p.id)}
                renderItem={renderProduct}
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, gap: 12 }}
                snapToAlignment="start"
                initialNumToRender={4}
                windowSize={5}
              />
            ) : (
              <View style={styles.empty}>
                <View style={[styles.emptyIcon, { backgroundColor: `${config.color}14` }]}>
                  <Package size={20} color={config.color} strokeWidth={2} />
                </View>
                <Text style={{ fontSize: 13, fontFamily: fonts.semibold, color: "#334155" }}>{`No products added yet in ${headerName}`}</Text>
                <Text style={{ fontSize: 11, fontFamily: fonts.regular, color: "#94A3B8", textAlign: "center", maxWidth: 280 }}>Products added to this category will automatically start appearing here</Text>
              </View>
            )}
          </LinearGradient>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { width: "100%", paddingVertical: 28, marginVertical: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  titleBar: { width: 6, height: 20, borderRadius: 3 },
  heading: { fontSize: 20, lineHeight: 26, fontFamily: fonts.bold, color: "#212121", letterSpacing: -0.3 },
  banner: { width: "100%", borderRadius: 16, overflow: "hidden", backgroundColor: "#fff", borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
  noBanner: { width: "100%", minHeight: 105, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(203,213,225,0.8)", backgroundColor: "rgba(255,255,255,0.7)", padding: 20, alignItems: "center", justifyContent: "center", gap: 12 },
  noBannerIcon: { width: 48, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  noBannerTag: { fontSize: 10, fontFamily: fonts.bold, letterSpacing: 0.8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: "hidden" },
  pCard: { width: 140, backgroundColor: "#fff", borderRadius: 16, padding: 10, borderWidth: 1, borderColor: "#fff", shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  pImg: { width: "100%", aspectRatio: 1, padding: 6, borderRadius: 12, backgroundColor: "#f8f9fa", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  pName: { fontSize: 13, lineHeight: 17, fontFamily: fonts.semibold, color: "#212121" },
  pVariant: { fontSize: 11, fontFamily: fonts.medium, color: "#64748B", marginTop: 2 },
  pPriceRow: { marginTop: 2, flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 6 },
  pPrice: { fontSize: 13, fontFamily: fonts.bold, color: "#212121" },
  pMrp: { fontSize: 11, fontFamily: fonts.regular, color: "#94A3B8", textDecorationLine: "line-through" },
  pOff: { fontSize: 11, fontFamily: fonts.bold, color: "#16a34a" },
  empty: { marginHorizontal: 16, marginBottom: 8, paddingVertical: 24, paddingHorizontal: 16, backgroundColor: "rgba(255,255,255,0.6)", borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(226,232,240,0.9)", alignItems: "center", gap: 6 },
  emptyIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 2 },
});

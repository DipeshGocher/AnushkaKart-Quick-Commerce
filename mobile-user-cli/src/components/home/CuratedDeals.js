import { View, Text, FlatList, Pressable, StyleSheet, Linking } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import Svg, { Path } from "react-native-svg";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { categoryTarget } from "./GreetingSection";
import { fonts } from "../../theme";

// "Top Category Deals" strip (web components/home/CuratedCategoryDealsSection.jsx, home page).
const DEFAULT_OFFERS = ["Min. 50% Off", "Min. 30% Off", "Min. 40% Off", "Up to 60% Off", "Min. 35% Off", "Up to 70% Off", "Min. 45% Off", "Min. 25% Off"];
const SPARKLE = "M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z";
const FALLBACK_IMAGE = "https://cdn-icons-png.flaticon.com/128/2321/2321831.png";

const THEMES = {
  grocery: { title: "Daily Grocery Deals", bottomBgColor: "#059669" },
  electronics: { title: "Electronics Mega Deals", bottomBgColor: "#1e3a8a" },
  mobiles: { title: "Smartphones & Deals", bottomBgColor: "#2563eb" },
  beauty: { title: "Men's grooming deals", bottomBgColor: "#2563eb" },
  fashion: { title: "Fashion & Lifestyle Deals", bottomBgColor: "#7c3aed" },
  home: { title: "Home & Kitchen Deals", bottomBgColor: "#0f766e" },
  medicine: { title: "Health & Wellness Deals", bottomBgColor: "#0d9488" },
  all: { title: "Top Category Deals", bottomBgColor: "#2563eb" },
};
const resolveTheme = (name = "", slug = "") => {
  const text = `${name || ""} ${slug || ""}`.toLowerCase();
  if (/grocer/i.test(text)) return THEMES.grocery;
  if (/electr/i.test(text)) return THEMES.electronics;
  if (/mobil|phone|smartphon/i.test(text)) return THEMES.mobiles;
  if (/beaut|groom|cosmetic|skin/i.test(text)) return THEMES.beauty;
  if (/fashion|cloth|apparel/i.test(text)) return THEMES.fashion;
  if (/home|appliance|kitchen/i.test(text)) return THEMES.home;
  if (/med|health|pharma/i.test(text)) return THEMES.medicine;
  return THEMES.all;
};

// pageType "home" = All tab, "header" = a header category page (colours / title follow the category).
export default function CuratedDeals({ heroConfig, subCategories = [], pageType = "home", headerCategory = null }) {
  const theme = pageType === "home" ? THEMES.all : resolveTheme(headerCategory?.name, headerCategory?.slug);
  const router = useRouter();
  const curated = heroConfig?.curatedDeals;
  if (curated && curated.enabled === false) return null;

  let items = [];
  if (Array.isArray(curated?.items) && curated.items.length) {
    items = curated.items.map((item, idx) => {
      const cat = item.categoryId;
      return {
        id: cat?._id || `deal-${idx}`,
        name: item.title?.trim() || cat?.name || "Special Deal",
        image: item.imageUrl?.trim() || cat?.image || cat?.icon || "",
        offerText: item.offerText?.trim() || DEFAULT_OFFERS[idx % DEFAULT_OFFERS.length],
        rawCategory: cat,
        linkValue: item.linkValue || "",
      };
    });
  } else if (subCategories.length) {
    // No curated items set by the admin: show the first sub-categories, as the web does.
    items = subCategories.filter((s) => !s.isTopDealsPromo).slice(0, 10).map((sub, idx) => ({
      id: sub._id || `deal-${idx}`,
      name: sub.name,
      image: sub.image || sub.icon || "",
      offerText: DEFAULT_OFFERS[idx % DEFAULT_OFFERS.length],
      rawCategory: sub,
      linkValue: "",
    }));
  }
  if (!items.length) return null;

  const title = curated?.title?.trim() || theme.title || "Curated Deals";
  const topBg = curated?.cardTopBgColor?.trim() || "#FAF8F5";
  const bottomBg = curated?.cardBottomBgColor?.trim() || theme.bottomBgColor || "#2563eb";
  const textColor = curated?.cardTextColor?.trim() || "#FFFFFF";

  const open = (item) => {
    if (item.linkValue) {
      if (/^https?:/i.test(item.linkValue)) Linking.openURL(item.linkValue).catch(() => {});
      else router.push(item.linkValue);
      return;
    }
    router.push(categoryTarget(item.rawCategory || item, item.name, headerCategory));
  };

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{title}</Text>
      <FlatList
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(it, i) => String(it.id || i)}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 8, paddingTop: 2 }}
        renderItem={({ item }) => (
          <Pressable onPress={() => open(item)} style={styles.card}>
            <View style={[styles.top, { backgroundColor: topBg }]}>
              <Image
                source={{ uri: item.image ? applyCloudinaryTransform(item.image, IMAGE_PRESETS.CATEGORY_TILE) : FALLBACK_IMAGE }}
                style={{ maxHeight: 116, width: "100%", height: 116 }}
                contentFit="contain"
              />
            </View>
            <View style={styles.waveWrap} pointerEvents="none">
              <Svg viewBox="0 0 160 28" preserveAspectRatio="none" width="100%" height={28}>
                <Path d="M0 16 C35 22 75 24 110 12 C130 5 145 2 160 1 L160 28 L0 28 Z" fill={bottomBg} />
              </Svg>
              <View style={styles.sparkles}>
                <Svg viewBox="0 0 24 24" width={14} height={14}><Path d={SPARKLE} fill="rgba(255,255,255,0.95)" /></Svg>
                <Svg viewBox="0 0 24 24" width={8} height={8} style={{ marginTop: -6, marginLeft: 2 }}><Path d={SPARKLE} fill="rgba(255,255,255,0.8)" /></Svg>
              </View>
            </View>
            <View style={[styles.bottom, { backgroundColor: bottomBg }]}>
              <Text style={[styles.name, { color: textColor }]} numberOfLines={1}>{item.name}</Text>
              <Text style={[styles.offer, { color: textColor }]} numberOfLines={1}>{item.offerText}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginVertical: 12 },
  title: { paddingHorizontal: 16, marginBottom: 10, fontFamily: fonts.bold, fontSize: 17, lineHeight: 23, color: "#0F172A" },
  card: { width: 142, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "rgba(241,245,249,0.9)", backgroundColor: "#FFFFFF", shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  top: { width: "100%", height: 142, padding: 10, alignItems: "center", justifyContent: "center" },
  waveWrap: { marginTop: -24, width: "100%", overflow: "hidden", zIndex: 10 },
  sparkles: { position: "absolute", right: 14, top: 4, flexDirection: "row", alignItems: "center" },
  bottom: { width: "100%", paddingHorizontal: 10, paddingBottom: 10, paddingTop: 2, minHeight: 56, marginTop: -1, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 16, textAlign: "center", width: "100%" },
  offer: { fontFamily: fonts.extrabold, fontSize: 13.5, lineHeight: 17, marginTop: 2, textAlign: "center", width: "100%" },
});

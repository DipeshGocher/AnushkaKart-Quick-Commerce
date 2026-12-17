import { useMemo, useRef } from "react";
import { View, Text, Pressable, StyleSheet, Animated, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { ImageOff } from "lucide-react-native";
import { useSettings } from "../../settings/SettingsContext";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { fonts } from "../../theme";

// "Best Selling Categories" (web components/home/TopDealsOnProducts.jsx): sub-categories in swipeable columns of 2.
const processSubcategories = (allItems, settings) => {
  const subs = allItems.filter((c) => (c.type === "subcategory" || !c.type) && c.status !== "inactive" && c.catalogType !== "refurbished");
  const explicitIds = Array.isArray(settings?.bestSellingCategoryIds) && settings.bestSellingCategoryIds.length > 0 ? settings.bestSellingCategoryIds.map(String) : [];
  if (explicitIds.length > 0) {
    const itemMap = new Map(allItems.map((c) => [String(c._id || c.id), c]));
    const explicit = explicitIds.map((id) => itemMap.get(id)).filter(Boolean);
    if (explicit.length > 0) return explicit;
  }
  const featured = subs.filter((c) => c.isFeatured === true);
  if (featured.length > 0) return featured;
  const withImages = subs.filter((s) => s.image && typeof s.image === "string" && s.image.trim() !== "");
  const others = subs.filter((s) => !s.image || typeof s.image !== "string" || s.image.trim() === "");
  return [...withImages, ...others].slice(0, 24);
};

export default function BestSellingCategories({ allCategories }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { settings } = useSettings();
  const scrollX = useRef(new Animated.Value(0)).current;
  const title = settings?.bestSellingTitle?.trim() || "Best Selling Categories";

  const subcategories = useMemo(() => processSubcategories(allCategories || [], settings), [allCategories, settings]);
  const columns = useMemo(() => {
    const cols = [];
    for (let i = 0; i < subcategories.length; i += 6) {
      const chunk = subcategories.slice(i, i + 6);
      const top = chunk.slice(0, 3);
      const bottom = chunk.slice(3, 6);
      const n = Math.max(top.length, bottom.length);
      for (let c = 0; c < n; c++) cols.push([top[c], bottom[c]].filter(Boolean));
    }
    return cols;
  }, [subcategories]);

  if (!subcategories.length) return null;

  const gap = 10;
  const inner = width - 28 - 8; // section padding 14 + scroller padding 4
  const isMulti = columns.length > 3;
  const colW = isMulti ? (inner - 18) / 3.18 : (inner - gap * 2) / 3;
  const maxScroll = Math.max(1, columns.length * colW + (columns.length - 1) * gap - inner);

  const renderCard = (sub) => {
    const id = sub._id || sub.id;
    const image = sub.image && typeof sub.image === "object" ? sub.image.url || sub.image.secure_url : sub.image;
    const parentTarget = sub.parentId?._id || sub.parentId || sub.slug || id;
    return (
      <Pressable
        key={id}
        onPress={() => router.push({ pathname: "/category/[header]", params: { header: String(parentTarget), activeSubcategoryId: String(id) } })}
        style={styles.card}
      >
        <View style={styles.imgBox}>
          {image ? (
            <Image source={{ uri: applyCloudinaryTransform(image, IMAGE_PRESETS.CATEGORY_TILE) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
          ) : (
            <ImageOff size={28} color="#CBD5E1" />
          )}
        </View>
        <View style={{ marginTop: 6, marginBottom: 4, width: "100%", paddingHorizontal: 2 }}>
          <Text numberOfLines={2} style={styles.name}>
            {sub.name}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <LinearGradient colors={["#ffffff", "#F8C6C7", "#F8C6C7", "#ffffff"]} locations={[0, 0.14, 0.86, 1]} style={styles.section}>
      <Text style={styles.title}>{title}</Text>
      {isMulti ? (
        <>
          <Animated.FlatList
            data={columns}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyExtractor={(_, i) => String(i)}
            snapToInterval={colW + gap}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 4, paddingBottom: 4, gap }}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
            scrollEventThrottle={16}
            renderItem={({ item }) => <View style={{ width: colW, gap }}>{item.map(renderCard)}</View>}
          />
          <View style={styles.pillTrack}>
            <Animated.View
              style={[styles.pillThumb, { transform: [{ translateX: scrollX.interpolate({ inputRange: [0, maxScroll], outputRange: [0, 28], extrapolate: "clamp" }) }] }]}
            />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: "row", gap, paddingHorizontal: 4 }}>
          {columns.map((col, i) => (
            <View key={i} style={{ width: colW, gap }}>
              {col.map(renderCard)}
            </View>
          ))}
        </View>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  section: { width: "100%", paddingVertical: 28, paddingHorizontal: 14, marginVertical: 8 },
  title: { fontSize: 17, fontFamily: fonts.black, letterSpacing: -0.3, color: "#111827", marginBottom: 14, paddingHorizontal: 4 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 8, borderWidth: 1, borderColor: "#fff", alignItems: "center", justifyContent: "space-between", minHeight: 140, width: "100%", shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  imgBox: { width: "100%", aspectRatio: 1, padding: 4, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  name: { fontSize: 12, fontFamily: fonts.bold, color: "#111827", textAlign: "center", lineHeight: 16 },
  pillTrack: { width: 48, height: 4, backgroundColor: "rgba(0,0,0,0.1)", borderRadius: 2, alignSelf: "center", marginTop: 12, overflow: "hidden" },
  pillThumb: { height: "100%", width: 20, backgroundColor: "rgba(0,0,0,0.4)", borderRadius: 2 },
});

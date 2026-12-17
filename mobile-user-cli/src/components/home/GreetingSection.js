import { View, Text, FlatList, Pressable, StyleSheet } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import { ShoppingBag, Sun } from "lucide-react-native";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { slugify } from "../../utils/slug";
import { fonts } from "../../theme";

// "Welcome ..." strip with the main-category cards (web AllCategoriesGreeting.jsx).
export function categoryTarget(rawCat, fallbackName = "", headerFallback = null) {
  const parent = rawCat?.parentId && typeof rawCat.parentId === "object" ? rawCat.parentId : null;
  const isSub = rawCat?.type === "subcategory" || !!(parent && parent.parentId && typeof parent.parentId === "object");
  const isMain = rawCat?.type === "category" || !!parent;
  const slugOf = (c, name = "") => c?.slug || slugify(c?.name || name);
  if (isSub && parent) {
    const header = (parent.parentId && typeof parent.parentId === "object" ? parent.parentId : null) || headerFallback;
    const hSlug = slugOf(header);
    const mSlug = slugOf(parent);
    const sSlug = slugOf(rawCat, fallbackName);
    if (hSlug && mSlug) return { pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug, sub: sSlug } };
  } else if (isMain && parent) {
    const hSlug = slugOf(parent);
    const mSlug = slugOf(rawCat, fallbackName);
    if (hSlug && mSlug) return { pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug } };
  }
  return { pathname: "/category/[header]", params: { header: rawCat?.slug || rawCat?._id || rawCat?.id || "all" } };
}

export default function GreetingSection({ categories, firstName, greetingConfig }) {
  const router = useRouter();
  let list = categories || [];
  if (Array.isArray(greetingConfig?.categoryIds) && greetingConfig.categoryIds.length) {
    const resolved = greetingConfig.categoryIds
      .filter(Boolean)
      .map((cat) => {
        if (typeof cat === "object" && cat.name) {
          return { id: cat._id || cat.id, name: cat.name, image: cat.image || cat.icon || "", slug: cat.slug || "", rawCategory: cat };
        }
        const found = (categories || []).find((c) => String(c.id || c._id) === String(cat));
        return found ? { ...found, rawCategory: found } : null;
      })
      .filter(Boolean);
    if (resolved.length) list = resolved;
  }
  if (greetingConfig?.enabled === false || !list.length) return null;

  const bg = greetingConfig?.bgColor?.trim() || "#ffe078";
  const heading = greetingConfig?.titleColor?.trim() || "#242424";
  const title = (greetingConfig?.title?.trim() || "Good Afternoon, {name}! ☀️").replace(/\{name\}/gi, firstName || "Friend");
  const cardBg = greetingConfig?.cardBgColor?.trim() || "#ffffff";
  const nameBg = greetingConfig?.cardNameBgColor?.trim() || "#2563eb";
  const nameColor = greetingConfig?.cardNameTextColor?.trim() || "#FFFFFF";

  return (
    <View style={[styles.section, { backgroundColor: bg }]}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: heading }]}>{title}</Text>
        {!(title.toLowerCase().includes("sun") || title.includes("☀️")) && <Sun size={24} color="#f59e0b" fill="#facc15" strokeWidth={1.8} />}
      </View>
      <FlatList
        data={list}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(c, i) => String(c.id || c._id || i)}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 8 }}
        style={{ marginTop: 16 }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(categoryTarget(item.rawCategory || item, item.name))}
            style={[styles.card, { backgroundColor: cardBg }]}
          >
            <View style={styles.imageBox}>
              {item.image ? (
                <Image source={{ uri: applyCloudinaryTransform(item.image, IMAGE_PRESETS.CATEGORY_FILL) }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
              ) : (
                <ShoppingBag size={30} color="#94A3B8" />
              )}
            </View>
            <View style={[styles.nameBar, { backgroundColor: nameBg }]}>
              <Text style={[styles.name, { color: nameColor }]} numberOfLines={1}>{item.name}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginVertical: 12, paddingVertical: 20 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  title: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 24, flexShrink: 1 },
  card: { width: 114, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "rgba(0,0,0,0.05)", shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  imageBox: { width: "100%", aspectRatio: 1, alignItems: "center", justifyContent: "center", padding: 8 },
  nameBar: { minHeight: 34, paddingVertical: 8, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.bold, fontSize: 12, textAlign: "center" },
});

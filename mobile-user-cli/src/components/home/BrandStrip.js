import { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import { customerApi } from "../../api/customerApi";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { fonts } from "../../theme";

// "Favourite Brands" of a header category page: the brands the admin linked to this header (Admin > Brands),
// in two rows that scroll sideways. A tap opens the Brand Store page of the brand.
const cache = new Map();
const PALETTE = ["#EAF4FF", "#EEEBFF", "#FDF1E3", "#E7F8EE", "#FDECEF", "#E8F7F9"];

export default function BrandStrip({ headerId, cardW: cardWidth }) {
  const router = useRouter();
  const { width: screenW } = useWindowDimensions();
  const [brands, setBrands] = useState(() => cache.get(String(headerId)) || []);

  useEffect(() => {
    if (!headerId) return undefined;
    let alive = true;
    const key = String(headerId);
    if (cache.has(key)) setBrands(cache.get(key));
    else setBrands([]);
    customerApi
      .getBrands({ headerId: key })
      .then((res) => {
        if (!alive) return;
        const list = res?.data?.result || res?.data?.results || res?.data || [];
        const clean = (Array.isArray(list) ? list : []).filter((b) => b && b.slug && b.name);
        cache.set(key, clean);
        setBrands(clean);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [headerId]);

  if (brands.length === 0) return null;
  const cardW = cardWidth || Math.floor((screenW - 32 - 40) / 5);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Favourite Brands</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
        {brands.map((b, i) => (
          <Pressable
            key={String(b._id || b.slug)}
            onPress={() => router.push({ pathname: "/brand/[slug]", params: { slug: b.slug } })}
            style={[styles.card, { width: cardW, height: Math.round(cardW * 0.95), backgroundColor: PALETTE[i % PALETTE.length] }]}
            accessibilityLabel={b.name}
          >
            {b.logo ? (
              <Image source={{ uri: applyCloudinaryTransform(b.logo, IMAGE_PRESETS.CATEGORY_TILE) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
            ) : (
              <Text style={styles.logoText} numberOfLines={2}>{b.name}</Text>
            )}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  section: { marginTop: 18 },
  title: { paddingHorizontal: 16, marginBottom: 10, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: "#0F172A", letterSpacing: -0.3 },
  card: { borderRadius: 8, padding: 5, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, borderColor: "#E2E8F0" },
  logoText: { fontFamily: fonts.black, fontSize: 10, color: "#0F172A", textAlign: "center" },
});
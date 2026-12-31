import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import { customerApi } from "../../api/customerApi";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { fonts } from "../../theme";
import useLiveRefresh from "../../live/useLiveRefresh";

// "Favourite Brands" of a header category page: the brands the admin linked to this header (Admin > Brands),
// 5 in a row; more than 5 go to the next row. A tap opens the Brand Store page of the brand.
const cache = new Map();
const CARD_BG = "#F6F5F1"; // off-white, the same for every brand

export default function BrandStrip({ headerId, cardW: cardWidth }) {
  const router = useRouter();
  const { width: screenW } = useWindowDimensions();
  const [brands, setBrands] = useState(() => cache.get(String(headerId)) || []);

  const current = useRef(headerId);
  current.current = headerId;

  const load = useCallback((key) => {
    customerApi
      .getBrands({ headerId: key })
      .then((res) => {
        const list = res?.data?.result || res?.data?.results || res?.data || [];
        const clean = (Array.isArray(list) ? list : []).filter((b) => b && b.slug && b.name);
        cache.set(key, clean);
        if (String(current.current) === key) setBrands(clean);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!headerId) return;
    const key = String(headerId);
    if (cache.has(key)) setBrands(cache.get(key));
    else setBrands([]);
    load(key);
  }, [headerId, load]);

  useLiveRefresh(() => headerId && load(String(headerId)));

  if (brands.length === 0) return null;
  const cardW = cardWidth || Math.floor((screenW - 32 - 40) / 5);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Favourite Brands</Text>
      <View style={styles.grid}>
        {brands.map((b, i) => (
          <Pressable
            key={String(b._id || b.slug)}
            onPress={() => router.push({ pathname: "/brand/[slug]", params: { slug: b.slug } })}
            style={[styles.card, { width: cardW, height: Math.round(cardW * 0.95), backgroundColor: CARD_BG }]}
            accessibilityLabel={b.name}
          >
            {b.logo ? (
              <Image source={{ uri: applyCloudinaryTransform(b.logo, IMAGE_PRESETS.CATEGORY_TILE) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
            ) : (
              <Text style={styles.logoText} numberOfLines={2}>{b.name}</Text>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  section: { marginTop: 18 },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 10, paddingHorizontal: 16 },
  title: { paddingHorizontal: 16, marginBottom: 10, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: "#0F172A", letterSpacing: -0.3 },
  card: { borderRadius: 8, padding: 5, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, borderColor: "#E2E8F0" },
  logoText: { fontFamily: fonts.black, fontSize: 10, color: "#0F172A", textAlign: "center" },
});
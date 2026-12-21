import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Animated, Easing, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import { customerApi } from "../../api/customerApi";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";

// The brand logos strip of the Home page: every brand logo moves from right to left, again and again (the admin
// sets the background colour and can hide it: Admin CMS > Page Content > Home Page > Brand Strip).
let cached = null;
let cachedAt = 0;
const SPEED = 40; // pixels per second
const GAP = 12;
const isHex = (v) => typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());

export default function BrandMarquee({ config }) {
  const router = useRouter();
  const { width: screenW } = useWindowDimensions();
  const [brands, setBrands] = useState(cached || []);
  const [setW, setSetW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const hidden = config?.enabled === false;

  useEffect(() => {
    if (hidden) return undefined;
    let alive = true;
    if (cached && Date.now() - cachedAt < 300000) return undefined;
    customerApi
      .getBrands({})
      .then((res) => {
        const list = res?.data?.result || res?.data?.results || res?.data || [];
        const clean = (Array.isArray(list) ? list : []).filter((b) => b && b.slug && b.name && b.logo);
        cached = clean;
        cachedAt = Date.now();
        if (alive) setBrands(clean);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hidden]);

  useEffect(() => {
    if (!setW) return undefined;
    x.setValue(0);
    const loop = Animated.loop(Animated.timing(x, { toValue: -setW, duration: Math.round((setW / SPEED) * 1000), easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [setW, x]);

  if (hidden || brands.length === 0) return null;
  const bg = isHex(config?.bgColor) ? config.bgColor.trim() : "#F1F5F9";
  // enough copies of the list that the strip never shows an empty end
  const copies = setW > 0 ? Math.max(2, Math.ceil(screenW / setW) + 1) : 2;

  const items = brands.map((b) => (
    <Pressable
      key={String(b._id || b.slug)}
      onPress={() => router.push({ pathname: "/brand/[slug]", params: { slug: b.slug } })}
      style={styles.card}
      accessibilityLabel={b.name}
    >
      <Image source={{ uri: applyCloudinaryTransform(b.logo, IMAGE_PRESETS.CATEGORY_TILE) }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
    </Pressable>
  ));

  return (
    <View style={[styles.wrap, { backgroundColor: bg }]} testID="brand-marquee">
      <Animated.View style={[styles.track, { transform: [{ translateX: x }] }]}>
        <View style={styles.set} onLayout={(e) => setSetW(Math.round(e.nativeEvent.layout.width))}>{items}</View>
        {Array.from({ length: copies - 1 }).map((_, i) => (
          <View key={i} style={styles.set}>{items}</View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 18, paddingVertical: 14, overflow: "hidden" },
  track: { flexDirection: "row", alignSelf: "flex-start" },
  set: { flexDirection: "row", flexShrink: 0 },
  card: { width: 92, height: 54, marginRight: GAP, borderRadius: 10, backgroundColor: "#FFFFFF", padding: 8, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});

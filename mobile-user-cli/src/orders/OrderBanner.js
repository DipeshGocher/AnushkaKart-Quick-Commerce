import { useEffect, useRef, useState } from "react";
import { View, ScrollView, Pressable, Linking, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../components/Img";
import { useRouter, resolveHref } from "../navigation/router";
import { useSettings } from "../settings/SettingsContext";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";

// Banner on the Order Details page. Admin sets it in Layout & Branding > Order Page Banner (best size 1920 x 800; any shape shows in full and the page below moves).
// One banner = a plain picture; more than one = they slide by themselves and by swiping, with dots.
export default function OrderBanner({ horizontalPadding = 16 }) {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const { settings } = useSettings();
  const cfg = settings?.orderStatusBanner;
  const banners = (Array.isArray(cfg?.banners) ? cfg.banners : []).filter((b) => b?.image && b.status !== "inactive");
  const visible = cfg?.isVisible !== false && banners.length > 0;

  const width = screenWidth - horizontalPadding * 2;
  const [index, setIndex] = useState(0);
  const [ratios, setRatios] = useState({});
  // each banner is shown whole in its own shape; the page below moves down or up with the banner on screen
  const heightOf = (i) => Math.round(width / (ratios[i] || 2.4));
  const height = heightOf(Math.min(index, Math.max(0, banners.length - 1)));
  const scrollRef = useRef(null);
  const indexRef = useRef(0);
  indexRef.current = index;

  useEffect(() => {
    if (!visible || banners.length < 2) return undefined;
    const t = setInterval(() => {
      const next = (indexRef.current + 1) % banners.length;
      scrollRef.current?.scrollTo({ x: next * width, animated: true });
      setIndex(next);
    }, 4500);
    return () => clearInterval(t);
  }, [visible, banners.length, width]);

  if (!visible) return null;

  const open = (link) => {
    const to = String(link || "").trim();
    if (!to) return;
    if (/^https?:\/\//i.test(to)) {
      Linking.openURL(to).catch(() => {});
      return;
    }
    const path = to.startsWith("/") ? to : `/${to}`;
    if (resolveHref(path)) router.push(path);
  };

  return (
    <View>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        style={{ width, height, borderRadius: 14 }}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {banners.map((b, i) => (
          <Pressable key={`${b.image}${i}`} disabled={!b.link} onPress={() => open(b.link)} style={{ width, height: heightOf(i) }}>
            <Image source={{ uri: applyCloudinaryTransform(b.image, IMAGE_PRESETS.BANNER) }} style={{ width, height: heightOf(i), borderRadius: 14, backgroundColor: "#E2E8F0" }}
              contentFit="cover"
              onLoad={(e) => {
                const w = e?.source?.width;
                const h = e?.source?.height;
                if (w && h) setRatios((r) => (r[i] === w / h ? r : { ...r, [i]: w / h }));
              }}
            />
          </Pressable>
        ))}
      </ScrollView>
      {banners.length > 1 && (
        <View style={styles.dots}>
          {banners.map((_, i) => (
            <View key={i} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#CBD5E1" },
  dotOn: { width: 18, backgroundColor: "#0F172A" },
});

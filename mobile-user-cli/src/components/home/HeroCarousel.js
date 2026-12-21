import { useCallback, useState } from "react";
import { View, FlatList, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";

// Banner strip of the home page (web ExperienceBannerCarousel with peekNext): each banner is 84% of the
// screen wide so the next one peeks in; the height follows the picture.
export default function HeroCarousel({ items, onPressItem, fullWidth = false }) {
  const { width } = useWindowDimensions();
  // fullWidth: one banner at a time, with a 16 px margin on both sides (the category pages)
  const itemWidth = fullWidth ? width - 32 : Math.round(width * 0.84);
  const gap = 12;
  const [index, setIndex] = useState(0);
  const [ratios, setRatios] = useState({});

  const onViewable = useCallback(({ viewableItems }) => {
    if (viewableItems?.length) setIndex(viewableItems[0].index ?? 0);
  }, []);

  if (!items?.length) return null;
  const maxIndex = Math.max(0, items.length - 1);

  return (
    <View style={styles.wrap}>
      <FlatList
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item, i) => `${item.imageUrl}-${i}`}
        snapToInterval={itemWidth + gap}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: fullWidth ? 16 : 13, gap }}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item, index: i }) => (
          <Pressable onPress={() => onPressItem?.(item)} style={[styles.card, { width: itemWidth, aspectRatio: ratios[i] || 2.4 }]}>
            <Image
              source={{ uri: applyCloudinaryTransform(item.imageUrl, IMAGE_PRESETS.BANNER) }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              onLoad={(e) => {
                const w = e?.source?.width;
                const h = e?.source?.height;
                if (w && h && !ratios[i]) setRatios((r) => ({ ...r, [i]: w / h }));
              }}
            />
          </Pressable>
        )}
      />
      {items.length > 1 && (
        <View style={styles.dots}>
          {items.map((_, i) => (
            <View key={i} style={[styles.dot, i === Math.min(index, maxIndex) ? styles.dotActive : null]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, marginBottom: 4 },
  card: { borderRadius: 16, overflow: "hidden", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
  dots: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 8 },
  dot: { height: 6, width: 6, borderRadius: 3, backgroundColor: "#CBD5E1" },
  dotActive: { width: 24, backgroundColor: "#1E293B" },
});

import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import { pickerStates, pickVariantAfterTap, resolveVariant } from "../utils/variantMatrix";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { fonts } from "../theme";

// Size / Color style picker (web VariantOptionPicker.jsx). One row per option, titled "Select <Option>".
//  - chosen value: filled dark (a colour with photos shows its photo with a thick dark frame)
//  - available values: plain light-grey frame
//  - a chip is dashed + faded when that value is not sold together with the other choices
//  - a chip is struck through when that combination exists but is sold out
export default function VariantOptionPicker({ product, selectedVariant, onSelect, compact = false }) {
  const axes = product?.variantOptions || [];
  const selection = selectedVariant?.options || {};

  const tap = (axisName, value) => {
    const next = pickVariantAfterTap(product, selection, axisName, value);
    if (next) onSelect(next);
  };

  const photoOf = (axis, value) => {
    if (!axis.hasImages) return null;
    const v = (product?.variants || []).find((x) => String(x.options?.[axis.name] || "").toLowerCase() === String(value).toLowerCase() && (x.images || [])[0]);
    return v ? v.images[0] : null;
  };

  const chosen = resolveVariant(product, selection);
  const soldOut = chosen && !(Number(chosen.stock) > 0);

  return (
    <View style={[styles.wrap, compact ? { paddingTop: 4, marginBottom: 4 } : { padding: 12 }]}>
      {axes.map((axis) => {
        const states = pickerStates(product, axis.name, selection);
        return (
          <View key={axis.name}>
            <Text style={styles.title}>{`Select ${axis.name}`}</Text>
            <View style={styles.row}>
              {states.map((s) => {
                const photo = photoOf(axis, s.value);
                if (photo) {
                  return (
                    <Pressable
                      key={s.value}
                      onPress={() => tap(axis.name, s.value)}
                      accessibilityLabel={s.value}
                      style={[
                        styles.photoChip,
                        s.selected ? { borderWidth: 3, borderColor: "#4B5563" } : { borderWidth: 2, borderColor: "#D1D5DB" },
                        !s.exists && { borderWidth: 2, borderStyle: "dashed", borderColor: "#E5E7EB", opacity: 0.4 },
                        s.exists && !s.inStock && !s.selected && { opacity: 0.5 },
                      ]}
                    >
                      <Image source={{ uri: applyCloudinaryTransform(photo, IMAGE_PRESETS.ICON) }} style={styles.photo} contentFit="contain" />
                    </Pressable>
                  );
                }
                const base = s.selected
                  ? { borderColor: "#374151", backgroundColor: "#374151" }
                  : !s.exists
                    ? { borderColor: "#D1D5DB", borderStyle: "dashed", backgroundColor: "#F9FAFB" }
                    : { borderColor: "#D1D5DB", backgroundColor: "#FFFFFF" };
                const textColor = s.selected ? "#FFFFFF" : !s.exists ? "#D1D5DB" : !s.inStock ? "#9CA3AF" : "#1F2937";
                return (
                  <Pressable key={s.value} onPress={() => tap(axis.name, s.value)} style={[styles.chip, base]}>
                    <Text style={[styles.chipText, { color: textColor }, s.exists && !s.inStock && !s.selected && { textDecorationLine: "line-through" }]}>{s.value}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      {soldOut && <Text style={styles.soldNote}>This combination is sold out. Pick another option.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { rowGap: 16 },
  title: { fontSize: 15, fontFamily: fonts.bold, color: "#111827", marginBottom: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  photoChip: { width: 64, height: 64, borderRadius: 12, backgroundColor: "#FFFFFF", padding: 4, overflow: "hidden" },
  photo: { width: "100%", height: "100%" },
  chip: { minWidth: 52, borderRadius: 12, borderWidth: 2, paddingHorizontal: 16, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  chipText: { fontSize: 14, fontFamily: fonts.semibold },
  soldNote: { fontSize: 12, fontFamily: fonts.bold, color: "#EF4444" },
});

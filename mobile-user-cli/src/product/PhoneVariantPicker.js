import { View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import { matchingVariants, phoneAxes, phoneBoxLabel, phoneVariantChoices, pickVariantAfterTap, resolveVariant, samePhoneChoice, swatchOf, variantInStock, variantPriceInfo } from "../utils/variantMatrix";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { formatPrice } from "../utils/productUtils";
import { fonts } from "../theme";

const inr = (n) => formatPrice(n).replace("₹", "");

// Phone page variants (web PhoneVariantPicker.jsx), two blocks:
//   1. "Selected Color: Matte Silver" + one photo card per colour
//   2. "Variant: 128 GB + 6 GB" + one box per variant of that colour
export default function PhoneVariantPicker({ product, selectedVariant, onSelect }) {
  const { color, storage, ram, others } = phoneAxes(product);
  const hasBoxes = Boolean(storage || ram || others.length > 0); // a product with only a colour has no variant boxes
  const selection = selectedVariant?.options || {};
  const chosen = resolveVariant(product, selection) || selectedVariant;

  const colorPhoto = (value) => {
    const v = matchingVariants(product, { [color.name]: value }).find((x) => (x.images || [])[0]);
    return v ? v.images[0] : null;
  };
  const tapColor = (value) => {
    const next = pickVariantAfterTap(product, selection, color.name, value);
    if (next) onSelect(next);
  };
  const boxes = phoneVariantChoices(product, selection);

  return (
    <View style={{ rowGap: 12 }}>
      {color && (
        <View>
          <Text style={styles.label}>
            <Text style={styles.bold}>{`Selected ${color.name}:`}</Text>
            {` ${selection[color.name] || ""}`}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
            {color.values.map((value) => {
              const isSelected = String(selection[color.name] || "").toLowerCase() === String(value).toLowerCase();
              const list = matchingVariants(product, { [color.name]: value });
              const soldOut = list.length > 0 && !list.some(variantInStock);
              const photo = colorPhoto(value);
              const dot = swatchOf(value);
              return (
                <Pressable
                  key={value}
                  onPress={() => tapColor(value)}
                  accessibilityLabel={value}
                  style={[styles.colorCard, isSelected ? { borderWidth: 2, borderColor: "#1F2937" } : { borderWidth: 1, borderColor: "#D1D5DB" }, soldOut && !isSelected && { opacity: 0.5 }]}
                >
                  {photo ? (
                    <Image source={{ uri: applyCloudinaryTransform(photo, IMAGE_PRESETS.ICON) }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                  ) : (
                    <View style={{ alignItems: "center", gap: 4, paddingHorizontal: 2 }}>
                      {!!dot && <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: "#D1D5DB", backgroundColor: dot }} />}
                      <Text style={styles.colorText}>{value}</Text>
                    </View>
                  )}
                  {soldOut && <Text style={styles.colorSold}>Sold out</Text>}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {hasBoxes && (
      <View>
        <Text style={styles.label}>
          <Text style={styles.bold}>Variant:</Text>
          {` ${chosen ? phoneBoxLabel(product, chosen) : ""}`}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
          {boxes.map(({ variant: v, inStock }) => {
            const isSelected = chosen && samePhoneChoice(product, v, chosen);
            const soldOut = !inStock;
            const p = variantPriceInfo(v);
            return (
              <Pressable
                key={v.sku || v.name}
                onPress={() => onSelect(v)}
                style={[styles.box, isSelected ? { borderWidth: 2, borderColor: "#1F2937", backgroundColor: "#F9FAFB" } : { borderWidth: 1, borderColor: "#D1D5DB", backgroundColor: "#FFFFFF" }, soldOut && !isSelected && { opacity: 0.6 }]}
              >
                <Text style={styles.boxLabel}>{phoneBoxLabel(product, v)}</Text>
                {p.hasDiscount && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Text style={styles.boxOff}>{`↓${p.percent}%`}</Text>
                    <Text style={styles.boxMrp}>{inr(p.mrp)}</Text>
                  </View>
                )}
                <Text style={styles.boxPrice}>{`₹${inr(p.selling)}`}</Text>
                {soldOut && <Text style={styles.boxSold}>Sold out</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      )}
    </View>
  );
}

// Same look for a product whose variants are a plain list (for example "1 piece", "500 g"): one box per variant.
export function FlatVariantPicker({ variants, selectedVariant, onSelect }) {
  const list = (variants || []).filter((v) => v && v.name);
  if (list.length === 0) return null;
  const chosen = list.find((v) => (selectedVariant?.sku && v.sku === selectedVariant.sku) || v.name === selectedVariant?.name) || null;
  return (
    <View>
      <Text style={styles.label}>
        <Text style={styles.bold}>Variant:</Text>
        {` ${chosen?.name || ""}`}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        {list.map((v, i) => {
          const isSelected = chosen === v;
          const soldOut = typeof v.stock === "number" && v.stock <= 0;
          const p = variantPriceInfo(v);
          return (
            <Pressable
              key={v.sku || `${v.name}-${i}`}
              onPress={() => onSelect(v)}
              style={[styles.box, isSelected ? { borderWidth: 2, borderColor: "#1F2937", backgroundColor: "#F9FAFB" } : { borderWidth: 1, borderColor: "#D1D5DB", backgroundColor: "#FFFFFF" }, soldOut && !isSelected && { opacity: 0.6 }]}
            >
              <Text style={styles.boxLabel}>{v.name}</Text>
              {p.hasDiscount && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={styles.boxOff}>{`↓${p.percent}%`}</Text>
                  <Text style={styles.boxMrp}>{inr(p.mrp)}</Text>
                </View>
              )}
              {p.selling > 0 && <Text style={styles.boxPrice}>{`₹${inr(p.selling)}`}</Text>}
              {soldOut && <Text style={styles.boxSold}>Sold out</Text>}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: 8, fontSize: 13, fontFamily: fonts.regular, color: "#111827" },
  bold: { fontFamily: fonts.bold },
  colorCard: { width: 48, height: 56, borderRadius: 8, backgroundColor: "#FFFFFF", padding: 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  colorText: { fontSize: 9, fontFamily: fonts.semibold, color: "#374151", textAlign: "center" },
  colorSold: { position: "absolute", left: 0, right: 0, bottom: 0, textAlign: "center", fontSize: 8, fontFamily: fonts.bold, color: "#EF4444", backgroundColor: "rgba(255,255,255,0.9)" },
  box: { minWidth: 92, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  boxLabel: { fontSize: 12, fontFamily: fonts.bold, color: "#111827" },
  boxOff: { fontSize: 10, fontFamily: fonts.bold, color: "#15803D" },
  boxMrp: { fontSize: 10, fontFamily: fonts.regular, color: "#6B7280", textDecorationLine: "line-through" },
  boxPrice: { fontSize: 12, fontFamily: fonts.extrabold, color: "#111827" },
  boxSold: { fontSize: 10, fontFamily: fonts.bold, color: "#EF4444" },
});

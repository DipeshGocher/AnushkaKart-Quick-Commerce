import { useMemo } from "react";
import { View, Text, FlatList, StyleSheet, useWindowDimensions } from "react-native";
import ProductCard from "../ProductCard";
import { pickDealProducts } from "../../utils/dealProducts";
import { fonts } from "../../theme";

export { pickDealProducts };

// "Deals Of The Day": a row of the normal product cards (same outer design as the product grids) that scrolls sideways.
export default function DealsOfTheDay({ products, title, subtitle = "" }) {
  const { width: screenW } = useWindowDimensions();
  const cardW = Math.round((screenW - 32 - 12) / 2.15);
  const list = useMemo(() => (Array.isArray(products) ? products : []), [products]);
  if (list.length === 0) return null;
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.title}>{title || "Deals Of The Day"}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      <FlatList
        data={list}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p, i) => String(p._id || p.id || i)}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 6 }}
        initialNumToRender={3}
        windowSize={5}
        renderItem={({ item }) => <ProductCard product={item} style={{ width: cardW }} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 18 },
  head: { paddingHorizontal: 16, marginBottom: 10 },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: "#0F172A", letterSpacing: -0.3 },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: "#334155", marginTop: 2 },
});
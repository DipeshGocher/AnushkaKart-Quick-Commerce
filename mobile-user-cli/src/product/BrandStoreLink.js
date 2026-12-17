import { View, Text, Pressable, StyleSheet } from "react-native";
import { useRouter } from "../navigation/router";
import { ChevronRight } from "lucide-react-native";
import { fonts } from "../theme";

// "Visit the Samsung Store" above the product title. Opens the Brand Store page (/brand/<slug>).
export function BrandStoreLink({ product }) {
  const router = useRouter();
  const store = product?.brandStore;
  if (!store?.slug) return null;
  return (
    <Pressable onPress={() => router.push({ pathname: "/brand/[slug]", params: { slug: String(store.slug) } })} style={styles.link} hitSlop={6}>
      <Text style={styles.linkText}>{`Visit the ${store.storeName || `${store.name} Store`}`}</Text>
      <ChevronRight size={14} color="#2563EB" strokeWidth={2.5} />
    </Pressable>
  );
}

// Refurbished phone facts: condition, battery health, warranty. Shows nothing for other products.
export function RefurbishedInfo({ product }) {
  if (product?.conditionType !== "refurbished") return null;
  const d = product.refurbishedDetails || {};
  const facts = [];
  if (d.grade) facts.push(d.grade);
  if (d.batteryHealth) facts.push(`${d.batteryHealth}% battery health`);
  if (d.warrantyMonths !== undefined && d.warrantyMonths !== null && d.warrantyMonths !== "") {
    facts.push(Number(d.warrantyMonths) > 0 ? `${d.warrantyMonths} month${Number(d.warrantyMonths) === 1 ? "" : "s"} warranty` : "No warranty");
  }
  return (
    <View style={styles.facts}>
      <View style={[styles.pill, { backgroundColor: "#FEF3C7" }]}>
        <Text style={[styles.pillText, { color: "#92400E", textTransform: "uppercase", letterSpacing: 0.4 }]}>Refurbished</Text>
      </View>
      {facts.map((f) => (
        <View key={f} style={[styles.pill, { backgroundColor: "#F1F5F9" }]}>
          <Text style={[styles.pillText, { color: "#334155" }]}>{f}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4, alignSelf: "flex-start" },
  linkText: { fontSize: 13, fontFamily: fonts.bold, color: "#2563EB" },
  facts: { marginTop: 8, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  pill: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  pillText: { fontSize: 11, fontFamily: fonts.extrabold },
});

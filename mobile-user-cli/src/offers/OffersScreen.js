import { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tag, Sparkles, Clock, ArrowRight } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

// Port of customer/pages/OffersPage.jsx (coupon deals from /offers).
const BG = { blue: "#000000", green: "#6666FF", orange: "#F97316" };
const iconFor = (icon) => {
  const props = { size: 32, color: "#FFFFFF" };
  if (icon === "clock") return <Clock {...props} />;
  if (icon === "tag") return <Tag {...props} />;
  return <Sparkles {...props} />;
};

export default function OffersScreen() {
  const insets = useSafeAreaInsets();
  const [offers, setOffers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await customerApi.getOffers();
      const list = res.data?.results || res.data?.result || res.data || [];
      setOffers(Array.isArray(list) ? list : []);
    } catch {
      // keep what is shown
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(load);

  const sorted = [...offers].filter((o) => o.status === "active").sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#FFFFFF" }} contentContainerStyle={{ paddingTop: insets.top + 40, paddingHorizontal: 16, paddingBottom: 32 }}>
      <Text style={styles.h1}>Best Offers for You</Text>
      <Text style={styles.sub}>Grab these exclusive deals before they expire!</Text>

      {isLoading && (
        <View style={{ marginTop: 48, alignItems: "center" }}>
          <ActivityIndicator color="#94A3B8" />
          <Text style={styles.loading}>Loading offers...</Text>
        </View>
      )}

      {!isLoading && sorted.length > 0 && (
        <View style={{ marginTop: 56 }}>
          <Text style={styles.h3}>Coupon deals</Text>
          <View style={{ gap: 16 }}>
            {sorted.map((offer) => (
              <View key={offer._id} style={[styles.card, { backgroundColor: BG[offer.style] || BG.blue }]}>
                <View style={styles.iconBox}>{iconFor(offer.icon)}</View>
                <Text style={styles.cardTitle}>{offer.title}</Text>
                <Text style={styles.cardDesc}>{offer.description}</Text>
                <View style={styles.cardFoot}>
                  <View style={{ alignItems: "flex-end", gap: 8 }}>
                    <View style={styles.code}>
                      <Text style={styles.codeText}>{offer.code || "AUTO-APPLIED"}</Text>
                    </View>
                    {!!offer.appliesOnOrderNumber && <Text style={styles.applies}>Applies on order #{offer.appliesOnOrderNumber}</Text>}
                  </View>
                  <View style={styles.arrow}>
                    <ArrowRight size={24} color="#6666FF" />
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {!isLoading && sorted.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No active offers right now</Text>
          <Text style={styles.emptyText}>Check back soon. Our team is curating fresh deals for you.</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 30, fontFamily: fonts.black, color: "#6666FF", marginBottom: 12, lineHeight: 36 },
  sub: { fontSize: 18, fontFamily: fonts.medium, color: "#6B7280" },
  loading: { marginTop: 8, fontSize: 14, fontFamily: fonts.bold, color: "#94A3B8" },
  h3: { fontSize: 20, fontFamily: fonts.black, color: "#1E293B", marginBottom: 16 },
  card: { borderRadius: 24, padding: 32, overflow: "hidden", elevation: 4 },
  iconBox: { backgroundColor: "rgba(255,255,255,0.2)", padding: 12, borderRadius: 16, alignSelf: "flex-start", marginBottom: 24 },
  cardTitle: { fontSize: 30, fontFamily: fonts.black, color: "#FFFFFF", marginBottom: 12, lineHeight: 36 },
  cardDesc: { fontSize: 16, fontFamily: fonts.medium, color: "rgba(255,255,255,0.8)", marginBottom: 32, lineHeight: 26 },
  cardFoot: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  code: { backgroundColor: "rgba(0,0,0,0.2)", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12 },
  codeText: { fontSize: 18, fontFamily: fonts.bold, color: "#FFFFFF", letterSpacing: 2 },
  applies: { fontSize: 12, fontFamily: fonts.bold, color: "rgba(255,255,255,0.8)" },
  arrow: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  empty: { marginTop: 64, padding: 32, backgroundColor: "#F1F5F9", borderRadius: 40, borderWidth: 1, borderColor: "#E2E8F0", alignItems: "center" },
  emptyTitle: { fontSize: 24, fontFamily: fonts.bold, color: "#1E293B", marginBottom: 16, textAlign: "center" },
  emptyText: { fontSize: 16, fontFamily: fonts.regular, color: "#64748B", textAlign: "center" },
});

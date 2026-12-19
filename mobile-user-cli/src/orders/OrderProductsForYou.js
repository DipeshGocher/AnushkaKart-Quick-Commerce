import { useEffect, useState } from "react";
import { View, Text, StyleSheet, useWindowDimensions } from "react-native";
import { customerApi } from "../api/customerApi";
import { useLocation } from "../location/LocationContext";
import ProductCard from "../components/ProductCard";
import { fonts, colors } from "../theme";

const memoryCache = new Map();
const idOf = (p) => String(p?._id || p?.id || "");

// "Products For You" at the bottom of Order Details: more products from the SAME category as what the customer ordered,
// so they can buy again / buy something alike. Hidden when nothing is found.
export default function OrderProductsForYou({ order, horizontalPadding = 16 }) {
  const { width: screenWidth } = useWindowDimensions();
  const { currentLocation } = useLocation();
  const [items, setItems] = useState([]);
  const first = Array.isArray(order?.items) ? order.items[0] : null;
  const firstId = String(first?.product?._id || (typeof first?.product === "string" ? first.product : "") || "");
  const orderedIds = (Array.isArray(order?.items) ? order.items : []).map((i) => String(i?.product?._id || (typeof i?.product === "string" ? i.product : "") || "")).filter(Boolean);
  const orderedKey = orderedIds.join(",");
  const lat = currentLocation?.latitude;
  const lng = currentLocation?.longitude;

  useEffect(() => {
    if (!firstId) return undefined;
    const cacheKey = `${firstId}:${lat || ""}:${lng || ""}`;
    if (memoryCache.has(cacheKey)) setItems(memoryCache.get(cacheKey));
    let alive = true;
    // a little later, so the order itself shows first
    const timer = setTimeout(async () => {
      try {
        const pr = await customerApi.getProductById(firstId);
        const prod = pr.data?.result || pr.data?.product || null;
        const catId = prod?.categoryId?._id || prod?.categoryId || "";
        const headerId = prod?.headerId?._id || prod?.headerId || "";
        if (!alive || (!catId && !headerId)) return;
        const base = { limit: 16 };
        if (lat && lng) {
          base.lat = lat;
          base.lng = lng;
        }
        const pick = async (extra) => {
          const res = await customerApi.getProducts({ ...base, ...extra });
          const raw = res.data?.results || res.data?.result?.items || res.data?.result || [];
          return (Array.isArray(raw) ? raw : []).filter((p) => !orderedIds.includes(idOf(p)));
        };
        let list = catId ? await pick({ categoryId: catId }) : [];
        if (list.length < 4 && headerId) {
          const more = await pick({ headerId });
          if (more.length > list.length) list = more;
        }
        const finalList = list.slice(0, 8);
        memoryCache.set(cacheKey, finalList);
        if (alive) setItems(finalList);
      } catch {
        // optional section
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstId, orderedKey, lat, lng]);

  if (items.length === 0) return null;
  const gap = 12;
  const cardWidth = Math.floor((screenWidth - horizontalPadding * 2 - gap) / 2);

  return (
    <View style={{ marginTop: 4 }}>
      <Text style={styles.title}>Products For You</Text>
      <View style={[styles.grid, { gap }]}>
        {items.map((p) => (
          <ProductCard key={idOf(p)} product={p} style={{ width: cardWidth }} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 17, color: colors.slate900, marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
});

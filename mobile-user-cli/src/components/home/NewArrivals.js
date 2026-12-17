import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { Sparkles, Plus, Minus, ImageOff } from "lucide-react-native";
import { customerApi } from "../../api/customerApi";
import { useCart } from "../../cart/CartContext";
import { useOpenProduct } from "../../product/openProduct";
import { useVariantSelection } from "../../product/VariantSelection";
import { useDeliveryEligibility } from "../../utils/delivery";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { getProductPriceInfo, getProductVariantText, formatPrice, extractItems, resolveVariantStock } from "../../utils/productUtils";
import { fonts } from "../../theme";

// "New Arrivals" (web components/home/NewArrivalsSection.jsx): orange box, 3 products per row, + / - on the picture.
const NewArrivalCard = memo(function NewArrivalCard({ product, width }) {
  const openProduct = useOpenProduct();
  const { cart, addToCart, updateQuantity, removeFromCart } = useCart();
  const { openVariantSelection } = useVariantSelection();
  const { canAddToCart } = useDeliveryEligibility(product);

  const productId = product.id || product._id;
  const { currentPrice, originalPrice, hasDiscount, discountPercent } = getProductPriceInfo(product);
  const variantText = getProductVariantText(product);
  const image = product.image;

  const defaultVariant = useMemo(() => {
    const variants = Array.isArray(product?.variants) ? product.variants : [];
    if (variants.length === 0) return null;
    const picked = variants[0];
    return { key: String(picked?.sku || picked?.name || "").trim(), name: String(picked?.name || "").trim() };
  }, [product]);
  const variantKey = String(defaultVariant?.key || product?.variantSku || "").trim();
  const cartKey = `${productId}::${variantKey || ""}`;
  const cartItem = useMemo(
    () => cart.find((item) => `${item.id || item._id}::${String(item.variantSku || "").trim()}` === cartKey || (!variantKey && String(item.id || item._id) === String(productId))),
    [cart, cartKey, productId, variantKey],
  );
  const quantity = cartItem ? cartItem.quantity : 0;
  const maxAllowed = useMemo(() => {
    const stock = resolveVariantStock(product, variantKey);
    return stock > 0 ? Math.min(stock, 10) : 0;
  }, [product, variantKey]);

  const onAdd = useCallback(() => {
    if (!canAddToCart) return openProduct(product);
    if (Array.isArray(product?.variants) && product.variants.length > 1 && openVariantSelection) return openVariantSelection(product);
    addToCart({ ...product, id: productId, variantSku: variantKey, variantName: defaultVariant?.name || "" });
  }, [product, productId, variantKey, defaultVariant?.name, openVariantSelection, addToCart, canAddToCart, openProduct]);
  const onInc = useCallback(() => {
    if (quantity >= maxAllowed) return;
    updateQuantity(productId, 1, variantKey);
  }, [updateQuantity, productId, variantKey, quantity, maxAllowed]);
  const onDec = useCallback(() => {
    if (quantity === 1) removeFromCart(productId, variantKey);
    else updateQuantity(productId, -1, variantKey);
  }, [quantity, removeFromCart, updateQuantity, productId, variantKey]);

  return (
    <Pressable onPress={() => openProduct(product)} style={[styles.card, { width }]}>
      <View style={styles.imgBox}>
        {hasDiscount && discountPercent > 0 && (
          <View style={styles.off}>
            <Text style={styles.offText}>{`${discountPercent}% OFF`}</Text>
          </View>
        )}
        {image ? (
          <Image source={{ uri: applyCloudinaryTransform(image, IMAGE_PRESETS.PRODUCT_THUMB) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} recyclingKey={String(productId)} />
        ) : (
          <ImageOff size={24} color="#CBD5E1" />
        )}

        {quantity > 0 ? (
          <View style={styles.stepper}>
            <Pressable onPress={onDec} hitSlop={6} style={styles.stepBtn} accessibilityLabel="Decrease quantity">
              <Minus size={11} color="#fff" strokeWidth={2.8} />
            </Pressable>
            <Text style={styles.stepQty}>{quantity}</Text>
            <Pressable onPress={onInc} disabled={quantity >= maxAllowed} hitSlop={6} style={[styles.stepBtn, quantity >= maxAllowed && { opacity: 0.3 }]} accessibilityLabel="Increase quantity">
              <Plus size={11} color="#fff" strokeWidth={2.8} />
            </Pressable>
          </View>
        ) : !canAddToCart ? (
          <View style={styles.unavailable}>
            <Text style={styles.unavailableText}>Unavailable</Text>
          </View>
        ) : (
          <Pressable onPress={onAdd} style={styles.addBtn} accessibilityLabel="Add to cart">
            <Plus size={15} color="#fff" strokeWidth={2.8} />
          </Pressable>
        )}
      </View>

      <View style={{ flex: 1, justifyContent: "space-between" }}>
        <View>
          <Text numberOfLines={2} style={styles.name}>{product.name}</Text>
          <Text numberOfLines={1} style={styles.variant}>{variantText}</Text>
        </View>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatPrice(currentPrice)}</Text>
          {hasDiscount && <Text style={styles.mrp}>{formatPrice(originalPrice)}</Text>}
        </View>
      </View>
    </Pressable>
  );
});

let memoryCache = null;
let memoryCacheTime = 0;

export default function NewArrivals({ latitude, longitude }) {
  const { width: screenW } = useWindowDimensions();
  const [products, setProducts] = useState(memoryCache || []);
  const [loading, setLoading] = useState(!memoryCache || memoryCache.length === 0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (memoryCache && memoryCache.length > 0 && Date.now() - memoryCacheTime < 120000) {
      setLoading(false);
      return;
    }
    (async () => {
      if (!memoryCache || memoryCache.length === 0) setLoading(true);
      try {
        const params = { newArrivals: "true", sort: "newest", conditionType: "all", limit: 30, page: 1 };
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          params.lat = latitude;
          params.lng = longitude;
        }
        const res = await customerApi.getProducts(params);
        const raw = extractItems(res);
        if (cancelled) return;
        const formatted = raw.slice(0, 30).map((p) => ({
          ...p,
          id: p._id || p.id,
          image: p.mainImage || p.variants?.[0]?.images?.[0] || p.image || "",
          price: Number(p.salePrice || p.price) || 0,
          originalPrice: Number(p.price || p.variants?.[0]?.price) || 0,
          rating: Number(p.rating) > 0 ? Number(p.rating) : 5.0,
        }));
        memoryCache = formatted;
        memoryCacheTime = Date.now();
        setProducts(formatted);
        if (formatted.length === 0 && retry < 2) setTimeout(() => !cancelled && setRetry((n) => n + 1), 3000);
      } catch {
        if (!cancelled) {
          setProducts([]);
          if (retry < 2) setTimeout(() => !cancelled && setRetry((n) => n + 1), 3000);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, retry]);

  // section: margin 14, padding 12, grid gap 8 -> 3 columns
  const cardW = Math.floor((screenW - 28 - 24 - 2 - 16) / 3);

  if (loading && products.length === 0) {
    return (
      <View style={styles.section}>
        <View style={{ height: 24, width: 144, backgroundColor: "rgba(255,255,255,0.4)", borderRadius: 6, marginBottom: 12 }} />
        <View style={styles.grid}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <View key={i} style={{ width: cardW, height: 176, backgroundColor: "#fff", borderRadius: 16 }} />
          ))}
        </View>
      </View>
    );
  }
  if (products.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.title}>New Arrivals</Text>
        <Sparkles size={18} color="#e11d48" fill="#e11d48" />
      </View>
      <View style={styles.grid}>
        {products.map((p) => (
          <NewArrivalCard key={p.id || p._id} product={p} width={cardW} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginHorizontal: 14, marginTop: 16, borderRadius: 24, backgroundColor: "#FFB27F", paddingVertical: 16, paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(255,157,96,0.4)", overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12, paddingHorizontal: 2 },
  title: { fontSize: 17, fontFamily: fonts.extrabold, color: "#0F172A", letterSpacing: -0.3 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", justifyContent: "space-between", overflow: "hidden" },
  imgBox: { width: "100%", aspectRatio: 1, padding: 4, borderRadius: 12, backgroundColor: "#f8f9fa", alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: 6, borderWidth: 1, borderColor: "#F1F5F9" },
  off: { position: "absolute", top: 0, left: 0, zIndex: 10, backgroundColor: "#e11d48", paddingHorizontal: 6, paddingVertical: 2, borderTopLeftRadius: 12, borderBottomRightRadius: 8 },
  offText: { color: "#fff", fontSize: 9, fontFamily: fonts.black, letterSpacing: -0.2 },
  addBtn: { position: "absolute", bottom: 4, right: 4, width: 24, height: 24, backgroundColor: "#0b63b6", borderRadius: 8, alignItems: "center", justifyContent: "center", zIndex: 10, elevation: 3 },
  stepper: { position: "absolute", bottom: 4, right: 4, height: 24, backgroundColor: "#0b63b6", borderRadius: 8, flexDirection: "row", alignItems: "center", paddingHorizontal: 4, gap: 4, zIndex: 10, elevation: 3 },
  stepBtn: { width: 16, height: "100%", alignItems: "center", justifyContent: "center" },
  stepQty: { color: "#fff", fontSize: 11, fontFamily: fonts.black, minWidth: 12, textAlign: "center" },
  unavailable: { position: "absolute", bottom: 4, right: 4, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: "#F1F5F9", borderRadius: 8, borderWidth: 1, borderColor: "#E2E8F0", zIndex: 10 },
  unavailableText: { fontSize: 9, fontFamily: fonts.bold, color: "#94A3B8" },
  name: { fontSize: 11, lineHeight: 15, fontFamily: fonts.bold, color: "#1E293B", marginBottom: 2 },
  variant: { fontSize: 10, fontFamily: fonts.medium, color: "#64748B", marginBottom: 4 },
  priceRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 4, paddingTop: 2 },
  price: { fontSize: 12, fontFamily: fonts.black, color: "#0F172A" },
  mrp: { fontSize: 10, fontFamily: fonts.regular, color: "#94A3B8", textDecorationLine: "line-through" },
});

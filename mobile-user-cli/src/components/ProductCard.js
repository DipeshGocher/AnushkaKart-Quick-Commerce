import { memo, useCallback, useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "./Img";
import { useRouter } from "../navigation/router";
import { Heart, Star } from "lucide-react-native";
import { useWishlist } from "../cart/WishlistContext";
import { useAuth } from "../auth/AuthContext";
import { useOpenProduct } from "../product/openProduct";
import { useDeliveryEligibility } from "../utils/delivery";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { getProductPriceInfo, formatPrice, formatReviewCount } from "../utils/productUtils";
import { cardVariantLabel, cardVariantSummary, shortList } from "../utils/variantMatrix";
import { fonts } from "../theme";

// Flipkart style product card (web components/shared/ProductCard.jsx): grey image box (aspect 0.88),
// rating badge, brand + title on ONE line, variant text, discount / MRP / price.
// layout="row": one product per row - picture on the left, details on the right (Flipkart list style); used by the
// Products screen and the search results. The default grid card is unchanged.
function ProductCard({ product, style, layout = "grid" }) {
  const isRow = layout === "row";
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const openProduct = useOpenProduct();
  const { badge: deliveryBadge } = useDeliveryEligibility(product);

  const productId = product?.id || product?._id;
  const wishlisted = isInWishlist(productId);

  const totalStock = useMemo(() => {
    if (Array.isArray(product?.variants) && product.variants.length > 0) {
      return product.variants.reduce((acc, v) => acc + (typeof v.stock === "number" ? v.stock : 0), 0);
    }
    return Math.max(0, Number(product?.stock ?? 0));
  }, [product]);
  const isSoldOut = totalStock <= 0;
  const isRefurbished = product?.conditionType === "refurbished";
  const isLowStock = totalStock > 0 && totalStock <= 2;

  const { currentPrice, originalPrice, hasDiscount, discountPercent } = getProductPriceInfo(product);
  const variantText = cardVariantLabel(product);
  // the list rows tell everything the product comes in: all variants and all colours
  const summary = isRow ? cardVariantSummary(product) : { variants: [], colors: [] };
  const ratingVal = Number(product?.rating) > 0 ? Number(product.rating).toFixed(1) : "4.1";
  const reviewCount = formatReviewCount(product?.ratingsCount || product?.reviewsCount || product?.ratingCount, productId);
  const rawImg = product?.mainImage || product?.variants?.[0]?.images?.[0] || product?.image || "";

  const rawBrandName = product?.brand ? String(product.brand).trim() : "";
  const brandName = rawBrandName && String(product?.name || "").trim().toLowerCase().startsWith(rawBrandName.toLowerCase()) ? "" : rawBrandName;

  const onPressHeart = useCallback(() => {
    if (!isAuthenticated) {
      router.push({ pathname: "/login", params: { from: "/" } });
      return;
    }
    toggleWishlist(product);
  }, [isAuthenticated, router, toggleWishlist, product]);

  return (
    <Pressable onPress={() => openProduct(product)} style={[styles.card, isRow && styles.cardRow, style]}>
      <View style={[styles.imageBox, isRow && styles.imageBoxRow, isRefurbished && { paddingBottom: 30 }]}>
        {deliveryBadge && deliveryBadge.type === "unserviceable" ? (
          <View style={[styles.stockBadge, { backgroundColor: "#EF4444" }]}>
            <Text style={styles.stockBadgeText}>{(deliveryBadge.label || "❌ Out of Zone").toUpperCase()}</Text>
          </View>
        ) : isSoldOut ? (
          <View style={[styles.stockBadge, { backgroundColor: "rgba(51,65,85,0.9)" }]}>
            <Text style={styles.stockBadgeText}>SOLD OUT</Text>
          </View>
        ) : isLowStock ? (
          <View style={[styles.stockBadge, { backgroundColor: "#F59E0B" }]}>
            <Text style={styles.stockBadgeText}>{`ONLY ${totalStock} LEFT`}</Text>
          </View>
        ) : null}

        {rawImg ? (
          <Image
            source={{ uri: applyCloudinaryTransform(rawImg, IMAGE_PRESETS.PRODUCT_THUMB) }}
            style={styles.image}
            contentFit="contain"
            transition={120}
            recyclingKey={String(productId)}
          />
        ) : (
          <Text style={styles.noImage}>No image</Text>
        )}
        {isSoldOut && <View pointerEvents="none" style={styles.soldTint} />}

        <Pressable onPress={onPressHeart} hitSlop={8} style={styles.heart} accessibilityLabel="Wishlist">
          <Heart size={15} color={wishlisted ? "#EF4444" : "#64748B"} fill={wishlisted ? "#EF4444" : "none"} />
        </Pressable>

        {isRefurbished ? (
          <View style={styles.refurb}>
            <Text style={styles.refurbText}>REFURBISHED</Text>
          </View>
        ) : isRow ? null : (
          <View style={styles.rating}>
            <Text style={styles.ratingVal}>{ratingVal}</Text>
            <Star size={10} color="#008F5A" fill="#008F5A" />
            <Text style={styles.ratingCount}>{`(${reviewCount})`}</Text>
          </View>
        )}
      </View>

      <View style={isRow ? styles.info : undefined}>
      <Text numberOfLines={isRow ? 2 : 1} style={[styles.title, isRow && { marginTop: 2 }]}>
        {!!brandName && <Text style={styles.brand}>{`${brandName} `}</Text>}
        {product?.name}
      </Text>
      {isRow && summary.variants.length > 0 ? (
        <Text numberOfLines={2} style={styles.variant}>
          <Text style={styles.variantLabel}>Variants: </Text>
          {shortList(summary.variants, 4)}
        </Text>
      ) : (
        !!variantText && (
          <Text numberOfLines={1} style={styles.variant}>
            {variantText}
          </Text>
        )
      )}
      {isRow && summary.colors.length > 0 && (
        <Text numberOfLines={2} style={styles.variant}>
          <Text style={styles.variantLabel}>{summary.colors.length > 1 ? "Colors" : "Color"}: </Text>
          {shortList(summary.colors, 5)}
        </Text>
      )}

      {isRow && !isRefurbished ? (
        <View style={styles.ratingRow}>
          <Text style={styles.ratingVal}>{ratingVal}</Text>
          <Star size={10} color="#008F5A" fill="#008F5A" />
          <Text style={styles.ratingCount}>{`(${reviewCount})`}</Text>
        </View>
      ) : null}

      <View style={styles.priceRow}>
        {hasDiscount && discountPercent > 0 && <Text style={styles.discount}>{`↓${discountPercent}%`}</Text>}
        {hasDiscount && <Text style={styles.mrp}>{formatPrice(originalPrice).replace("₹", "")}</Text>}
        <Text style={styles.price}>{formatPrice(currentPrice)}</Text>
      </View>

      {isLowStock && <Text style={[styles.stockLine, { color: "#D97706" }]}>{`Hurry, only ${totalStock} left in stock!`}</Text>}
      {isSoldOut && <Text style={[styles.stockLine, { color: "#E11D48" }]}>Sold Out</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF" },
  cardRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  imageBoxRow: { width: 128 },
  info: { flex: 1, minWidth: 0 },
  ratingRow: { marginTop: 6, alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: "#F5F5F5", flexDirection: "row", alignItems: "center", gap: 4 },
  imageBox: { width: "100%", aspectRatio: 0.88, padding: 8, borderRadius: 12, backgroundColor: "#F0F0F0", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  noImage: { fontSize: 12, color: "#CBD5E1", fontFamily: fonts.regular },
  soldTint: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(255,255,255,0.4)" },
  stockBadge: { position: "absolute", top: 8, left: 8, zIndex: 20, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  stockBadgeText: { color: "#FFFFFF", fontSize: 10, fontFamily: fonts.black, letterSpacing: 0.8 },
  heart: { position: "absolute", top: 8, right: 8, zIndex: 20, width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" },
  rating: { position: "absolute", bottom: 8, left: 8, zIndex: 10, backgroundColor: "#FFFFFF", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 4 },
  ratingVal: { fontSize: 11, fontFamily: fonts.semibold, color: "#333333" },
  ratingCount: { fontSize: 10, fontFamily: fonts.regular, color: "#707070" },
  refurb: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: "#000000", paddingVertical: 6, alignItems: "center" },
  refurbText: { fontSize: 10, fontFamily: fonts.black, color: "#FFFFFF", letterSpacing: 0.8 },
  title: { marginTop: 10, paddingHorizontal: 2, fontSize: 14, fontFamily: fonts.regular, color: "#707070", letterSpacing: -0.2 },
  brand: { fontFamily: fonts.bold, color: "#333333" },
  variantLabel: { fontFamily: fonts.semibold, color: "#333333" },
  variant: { marginTop: 2, paddingHorizontal: 2, fontSize: 12, fontFamily: fonts.regular, color: "#707070" },
  priceRow: { marginTop: 6, paddingHorizontal: 2, flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 6 },
  discount: { fontSize: 13, fontFamily: fonts.bold, color: "#008F5A" },
  mrp: { fontSize: 12, fontFamily: fonts.regular, color: "#777777", textDecorationLine: "line-through" },
  price: { fontSize: 15, fontFamily: fonts.bold, color: "#333333" },
  stockLine: { marginTop: 4, paddingHorizontal: 2, fontSize: 11, fontFamily: fonts.bold },
});

export default memo(ProductCard);

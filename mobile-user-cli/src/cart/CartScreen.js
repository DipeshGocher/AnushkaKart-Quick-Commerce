import { useMemo, useState, useCallback } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { Image } from "../components/Img";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, MapPin, Plus, Minus, Trash2, Heart, ArrowRight, Sparkles, Ban, AlertTriangle } from "lucide-react-native";
import { useCart } from "./CartContext";
import { useWishlist } from "./WishlistContext";
import { setDirectBuy } from "./directBuy";
import { useLocation } from "../location/LocationContext";
import LocationDrawer from "../location/LocationDrawer";
import EmptyCartAnimation from "../components/EmptyCartAnimation";
import { useDeliveryDecision } from "../utils/useDeliveryDecision";
import { resolveVariantStock } from "../utils/productUtils";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { toast } from "../utils/toast";
import { fonts } from "../theme";

// Port of customer/pages/CartPage.jsx (phone layout). Grocery cart only, same rules as the web page.
const MAX_PER_ORDER = 10;
const skuOf = (item) => String(item.variantSku || "").trim();
const idOf = (item) => item.id || item._id;

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { groceryCart: activeCart, groceryCartTotal: activeTotal, loading, removeFromCart, updateQuantity } = useCart();
  const { addToWishlist } = useWishlist();
  const { currentLocation, isLocationReady } = useLocation() || {};
  const [isLocationOpen, setIsLocationOpen] = useState(false);

  const { totalMrp, totalSavings } = useMemo(() => {
    let mrpSum = 0;
    let saleSum = 0;
    activeCart.forEach((item) => {
      const mrp = Number(item.price || 0);
      const sale = Number(item.salePrice || 0);
      const unitSale = sale > 0 && sale < mrp ? sale : mrp;
      const qty = Number(item.quantity || 1);
      const addons = Array.isArray(item.kitAddons) ? item.kitAddons.reduce((s, a) => s + Number(a.price || 0) * Number(a.quantity || 1), 0) : 0;
      mrpSum += (mrp + addons) * qty;
      saleSum += (unitSale + addons) * qty;
    });
    return { totalMrp: mrpSum, totalSavings: Math.max(0, mrpSum - saleSum) };
  }, [activeCart]);

  const destinationPincode = isLocationReady && currentLocation?.pincode ? String(currentLocation.pincode).trim() : "";
  const { decision, loading: isDeliveryLoading, error: deliveryError, getItem } = useDeliveryDecision(activeCart, destinationPincode);
  const deliveryReady = Boolean(decision && !isDeliveryLoading && !deliveryError);

  const unserviceable = useMemo(() => {
    if (!decision) return [];
    return activeCart.filter((item) => decision.items?.some((e) => String(e.productId) === String(idOf(item)) && !e.isDeliverable));
  }, [activeCart, decision]);

  const initialFulfillmentType = decision?.overallFulfillment === "LOCAL_RIDERS" ? "LOCAL" : "SHIPROCKET";

  const proceed = useCallback(() => {
    if (!deliveryReady) {
      toast.error(deliveryError || "Select a delivery address and wait while delivery is checked.");
      return;
    }
    if (unserviceable.length > 0) {
      toast.error(`Please remove fresh items not deliverable to pincode ${destinationPincode} before proceeding.`);
      return;
    }
    if (activeCart.some((item) => resolveVariantStock(item, skuOf(item)) <= 0)) {
      toast.error("Please remove sold out items from your cart before proceeding to checkout.");
      return;
    }
    if (activeCart.some((item) => item.quantity > resolveVariantStock(item, skuOf(item)))) {
      toast.error("Some items in your cart exceed available stock. Please adjust quantities before checkout.");
      return;
    }
    router.push({ pathname: "/checkout", params: { initialFulfillmentType, destinationPincode } });
  }, [deliveryReady, deliveryError, unserviceable, destinationPincode, activeCart, router, initialFulfillmentType]);

  const minus = (item) => {
    if (item.quantity <= 1) return;
    updateQuantity(idOf(item), -1, skuOf(item));
  };
  const plus = (item) => {
    const stock = resolveVariantStock(item, skuOf(item));
    const maxAllowed = stock > 0 ? Math.min(stock, MAX_PER_ORDER) : 0;
    if (item.quantity >= stock) {
      toast.error(`You cannot add more than available stock (${stock} units)`);
      return;
    }
    if (item.quantity >= maxAllowed) {
      toast.error(`Maximum allowed order quantity is ${maxAllowed} units per item`);
      return;
    }
    updateQuantity(idOf(item), 1, skuOf(item));
  };
  const moveToWishlist = (item) => {
    addToWishlist(item);
    removeFromCart(idOf(item), skuOf(item));
  };
  const buyNow = (item) => {
    if (!deliveryReady) {
      toast.error(deliveryError || "Select a delivery address and wait while delivery is checked.");
      return;
    }
    const isLocal = getItem(item)?.fulfillmentType === "LOCAL_RIDERS";
    setDirectBuy(item, {
      returnProductUrl: `/product/${item.slug || idOf(item)}`,
      initialFulfillmentType: isLocal ? "LOCAL" : "SHIPROCKET",
      destinationPincode,
    });
    router.push({ pathname: "/checkout", params: { fromBuyNow: "1" } });
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const displayAddress = currentLocation?.address || currentLocation?.formattedAddress || currentLocation?.name || "Select delivery location";
  const count = activeCart.length;
  const blocked = unserviceable.length > 0;

  if (loading && count === 0) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Header count={0} onBack={goBack} />
        <View style={styles.center}>
          <ActivityIndicator color="#0A24AC" />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <LocationDrawer isOpen={isLocationOpen} onClose={() => setIsLocationOpen(false)} />
      <Header count={count} onBack={goBack} />

      {count > 0 ? (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 150 + insets.bottom }} keyboardShouldPersistTaps="handled">
            <Pressable onPress={() => setIsLocationOpen(true)} style={styles.addressBar}>
              <MapPin size={16} color="#212121" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.deliverTo}>Deliver to:</Text>
                <Text style={styles.address} numberOfLines={1}>
                  {displayAddress}
                </Text>
              </View>
              <View style={styles.changeBtn}>
                <Text style={styles.changeText}>Change</Text>
              </View>
            </Pressable>

            {blocked && (
              <View style={styles.banner}>
                <Ban size={18} color="#DC2626" style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerTitle}>Quick Delivery Not Available for {unserviceable.length} Item(s)</Text>
                  <Text style={styles.bannerText}>Fresh grocery items are only delivered in local areas. Please remove them to proceed with your order.</Text>
                </View>
              </View>
            )}

            <View style={{ marginTop: 12 }}>
              {activeCart.map((item, index) => (
                <CartLine
                  key={`${idOf(item)}-${skuOf(item)}`}
                  item={item}
                  first={index === 0}
                  deliveryReady={deliveryReady}
                  deliveryCheck={getItem(item)}
                  onMinus={() => minus(item)}
                  onPlus={() => plus(item)}
                  onRemove={() => removeFromCart(idOf(item), skuOf(item))}
                  onWishlist={() => moveToWishlist(item)}
                  onBuyNow={() => buyNow(item)}
                />
              ))}
            </View>

            <View style={styles.priceBox}>
              <Text style={styles.priceHeading}>PRICE DETAILS ({count} {count === 1 ? "ITEM" : "ITEMS"})</Text>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Total MRP</Text>
                <Text style={styles.priceLabel}>₹{totalMrp}</Text>
              </View>
              {totalSavings > 0 && (
                <View style={styles.priceRow}>
                  <Text style={styles.discountLabel}>Discount on MRP</Text>
                  <Text style={styles.discountLabel}>- ₹{totalSavings}</Text>
                </View>
              )}
              <View style={styles.totalRow}>
                <Text style={styles.totalText}>Total Amount</Text>
                <Text style={styles.totalText}>₹{activeTotal}</Text>
              </View>
              {totalSavings > 0 && (
                <Text style={styles.saveBox}>You will save ₹{totalSavings} on this order!</Text>
              )}
            </View>
          </ScrollView>

          <View style={[styles.bottomBar, { paddingBottom: 12 + insets.bottom }]}>
            {totalSavings > 0 && (
              <View style={styles.saveStrip}>
                <Sparkles size={12} color="#059669" />
                <Text style={styles.saveStripText}>You'll save ₹{totalSavings} on this order</Text>
              </View>
            )}
            <View style={styles.bottomRow}>
              <View>
                {totalSavings > 0 && <Text style={styles.strike}>₹{totalMrp}</Text>}
                <Text style={styles.bottomTotal}>₹{activeTotal}</Text>
              </View>
              <Pressable onPress={proceed} style={({ pressed }) => [styles.proceed, blocked && styles.proceedBlocked, pressed && { opacity: 0.85 }]}>
                <Text style={[styles.proceedText, blocked && { color: "#475569" }]}>
                  {!deliveryReady ? "Checking delivery..." : blocked ? "Fix Cart" : "Proceed to buy"}
                </Text>
                <ArrowRight size={16} color={blocked ? "#475569" : "#212121"} strokeWidth={2.5} />
              </Pressable>
            </View>
          </View>
        </>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <View style={styles.emptyCard}>
            <EmptyCartAnimation onActionClick={() => router.push("/categories")} />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function Header({ count, onBack }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
        <ChevronLeft size={20} color="#1E293B" />
      </Pressable>
      <View>
        <Text style={styles.title}>My Cart</Text>
        {count > 0 && (
          <Text style={styles.subtitle}>
            {count} {count === 1 ? "item" : "items"} in grocery basket
          </Text>
        )}
      </View>
    </View>
  );
}

function CartLine({ item, first, deliveryReady, deliveryCheck, onMinus, onPlus, onRemove, onWishlist, onBuyNow }) {
  const mrp = Number(item.price || 0);
  const sale = Number(item.salePrice || 0);
  const unitPrice = sale > 0 && sale < mrp ? sale : mrp;
  const hasDiscount = mrp > unitPrice;
  const percent = hasDiscount ? Math.round(((mrp - unitPrice) / mrp) * 100) : 0;
  const stock = resolveVariantStock(item, skuOf(item));
  const maxAllowed = stock > 0 ? Math.min(stock, MAX_PER_ORDER) : 0;
  const plusDisabled = item.quantity >= maxAllowed;
  const minusDisabled = item.quantity <= 1;
  const uri = applyCloudinaryTransform(item.image || item.mainImage, IMAGE_PRESETS.PRODUCT_THUMB);

  return (
    <View style={[styles.line, !first && styles.lineBorder]}>
      <View style={{ flexDirection: "row", gap: 14 }}>
        <View style={{ alignItems: "center" }}>
          <View style={styles.imgBox}>{uri ? <Image source={{ uri }} style={{ width: 80, height: 80 }} contentFit="cover" /> : null}</View>
          <View style={styles.stepper}>
            <Pressable onPress={onMinus} disabled={minusDisabled} style={[styles.stepBtn, minusDisabled && styles.stepOff]} hitSlop={4}>
              <Minus size={13} color={minusDisabled ? "#CBD5E1" : "#334155"} strokeWidth={2.5} />
            </Pressable>
            <Text style={styles.qty}>{item.quantity}</Text>
            <Pressable onPress={onPlus} disabled={plusDisabled} style={[styles.stepBtn, plusDisabled && styles.stepOff]} hitSlop={4}>
              <Plus size={13} color={plusDisabled ? "#CBD5E1" : "#334155"} strokeWidth={2.5} />
            </Pressable>
          </View>
        </View>

        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.variant}>{item.variantName || item.weight || item.unit || "1 Unit"}</Text>
          <View style={styles.priceLine}>
            {hasDiscount && <Text style={styles.off}>↓ {percent}%</Text>}
            {hasDiscount && <Text style={styles.mrp}>₹{mrp}</Text>}
            <Text style={styles.price}>₹{unitPrice}</Text>
          </View>

          {stock <= 0 ? (
            <View style={[styles.badge, styles.badgeRose]}>
              <AlertTriangle size={11} color="#E11D48" />
              <Text style={[styles.badgeText, { color: "#E11D48" }]}>Sold Out - Please remove to proceed</Text>
            </View>
          ) : stock <= 2 ? (
            <View style={[styles.badge, styles.badgeAmber]}>
              <Text style={[styles.badgeText, { color: "#B45309" }]}>Hurry, only {stock} left in stock!</Text>
            </View>
          ) : null}

          {deliveryReady && !deliveryCheck?.isDeliverable && (
            <View style={[styles.badge, styles.badgeRed]}>
              <Ban size={11} color="#DC2626" />
              <Text style={[styles.badgeText, { color: "#DC2626", flexShrink: 1 }]}>{deliveryCheck?.warning || "Delivery unavailable for this item."}</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable onPress={onRemove} style={styles.actionBtn}>
          <Trash2 size={13} color="#424242" />
          <Text style={styles.actionText}>Remove</Text>
        </Pressable>
        <Pressable onPress={onWishlist} style={styles.actionBtn}>
          <Heart size={13} color="#424242" />
          <Text style={styles.actionText} numberOfLines={1}>
            Move to Wishlist
          </Text>
        </Pressable>
        <Pressable onPress={onBuyNow} style={styles.actionBtn}>
          <Text style={[styles.actionText, { fontFamily: fonts.bold, color: "#212121" }]}>Buy Now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#E5E5E5", backgroundColor: "#fff" },
  backBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: -4 },
  title: { fontSize: 16, fontFamily: fonts.bold, color: "#212121", lineHeight: 20 },
  subtitle: { fontSize: 11, fontFamily: fonts.semibold, color: "#64748B" },
  addressBar: { backgroundColor: "#F5F5F5", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "rgba(226,232,240,0.6)" },
  deliverTo: { fontSize: 11, fontFamily: fonts.semibold, color: "#616161" },
  address: { fontSize: 14, fontFamily: fonts.semibold, color: "#212121", marginTop: 2 },
  changeBtn: { borderWidth: 1, borderColor: "#D6D6D6", backgroundColor: "#fff", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  changeText: { fontSize: 12, fontFamily: fonts.bold, color: "#212121" },
  banner: { marginTop: 12, backgroundColor: "#FEF2F2", borderWidth: 1, borderColor: "#FECACA", borderRadius: 12, padding: 12, flexDirection: "row", gap: 10 },
  bannerTitle: { fontSize: 12, fontFamily: fonts.bold, color: "#B91C1C" },
  bannerText: { fontSize: 12, fontFamily: fonts.regular, color: "#475569", marginTop: 2, lineHeight: 18 },
  line: { paddingVertical: 12 },
  lineBorder: { borderTopWidth: 1, borderTopColor: "#E5E5E5" },
  imgBox: { width: 80, height: 80, borderRadius: 8, backgroundColor: "#F5F5F5", overflow: "hidden" },
  stepper: { marginTop: 8, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#D6D6D6", borderRadius: 6, overflow: "hidden", backgroundColor: "#fff" },
  stepBtn: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  stepOff: { backgroundColor: "#F8FAFC", opacity: 0.5 },
  qty: { width: 28, textAlign: "center", fontSize: 12, fontFamily: fonts.extrabold, color: "#0F172A" },
  name: { fontSize: 13, fontFamily: fonts.medium, color: "#212121", lineHeight: 18 },
  variant: { fontSize: 11, fontFamily: fonts.regular, color: "#757575", marginTop: 2 },
  priceLine: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 6, marginTop: 6 },
  off: { fontSize: 12, fontFamily: fonts.bold, color: "#16864A" },
  mrp: { fontSize: 11, fontFamily: fonts.regular, color: "#757575", textDecorationLine: "line-through" },
  price: { fontSize: 15, fontFamily: fonts.bold, color: "#212121" },
  badge: { marginTop: 8, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontFamily: fonts.bold },
  badgeRose: { backgroundColor: "#FFF1F2", borderColor: "#FECDD3" },
  badgeAmber: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  badgeRed: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  actions: { marginTop: 10, flexDirection: "row", gap: 6 },
  actionBtn: { flex: 1, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 8, borderWidth: 1, borderColor: "#D6D6D6", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  actionText: { fontSize: 11, fontFamily: fonts.semibold, color: "#424242", flexShrink: 1 },
  priceBox: { paddingVertical: 16, gap: 10 },
  priceHeading: { fontSize: 12, fontFamily: fonts.extrabold, color: "#94A3B8", letterSpacing: 0.8 },
  priceRow: { flexDirection: "row", justifyContent: "space-between" },
  priceLabel: { fontSize: 12, fontFamily: fonts.semibold, color: "#475569" },
  discountLabel: { fontSize: 12, fontFamily: fonts.bold, color: "#059669" },
  totalRow: { borderTopWidth: 1, borderTopColor: "#F1F5F9", paddingTop: 10, flexDirection: "row", justifyContent: "space-between" },
  totalText: { fontSize: 14, fontFamily: fonts.black, color: "#0F172A" },
  saveBox: { fontSize: 14, fontFamily: fonts.medium, color: "#16864A", backgroundColor: "#E7F8EF", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, overflow: "hidden" },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#E2E8F0", elevation: 12, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -4 } },
  saveStrip: { backgroundColor: "#ECFDF5", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: "#D1FAE5" },
  saveStripText: { fontSize: 11, fontFamily: fonts.bold, color: "#065F46" },
  bottomRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 12, paddingTop: 8 },
  strike: { fontSize: 11, fontFamily: fonts.semibold, color: "#94A3B8", textDecorationLine: "line-through" },
  bottomTotal: { fontSize: 16, fontFamily: fonts.black, color: "#0F172A" },
  proceed: { backgroundColor: "#FFDF00", borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  proceedBlocked: { backgroundColor: "#CBD5E1" },
  proceedText: { fontSize: 12, fontFamily: fonts.bold, color: "#212121" },
  emptyCard: { backgroundColor: "#fff", borderRadius: 24, padding: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", alignItems: "center" },
});

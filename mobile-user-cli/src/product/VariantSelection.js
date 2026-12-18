import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X, Minus, Plus, Package, Clock } from "lucide-react-native";
import { useCart } from "../cart/CartContext";
import { useAuth } from "../auth/AuthContext";
import { useDeliveryEligibility } from "../utils/delivery";
import { formatPrice } from "../utils/productUtils";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";
import SlideModal from "../components/SlideModal";

// Web VariantSelectionContext + components/shared/VariantSelectionSheet.jsx: bottom sheet to pick the variants
// (and quantities) of a product that has more than one variant, from a list card.
const VariantSelectionContext = createContext({});
export const useVariantSelection = () => useContext(VariantSelectionContext);

export function VariantSelectionProvider({ children }) {
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const openVariantSelection = useCallback((product) => {
    setSelectedProduct(product);
    setIsOpen(true);
  }, []);
  const closeVariantSelection = useCallback(() => setIsOpen(false), []);
  const value = useMemo(() => ({ selectedProduct, isOpen, openVariantSelection, closeVariantSelection }), [selectedProduct, isOpen, openVariantSelection, closeVariantSelection]);
  return (
    <VariantSelectionContext.Provider value={value}>
      {children}
      <VariantSelectionSheet />
    </VariantSelectionContext.Provider>
  );
}

function VariantSelectionSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { selectedProduct, isOpen, closeVariantSelection } = useVariantSelection();
  const { cart, updateQuantity, removeFromCart, addToCart } = useCart();
  const { isAuthenticated } = useAuth();
  const { canAddToCart, warning: deliveryWarning } = useDeliveryEligibility(selectedProduct);
  if (!selectedProduct) return null;

  const variants = selectedProduct.variants || [];
  const productId = selectedProduct.id || selectedProduct._id;
  const isRefurbished = selectedProduct.conditionType === "refurbished" || selectedProduct.catalogType === "refurbished" || Boolean(selectedProduct.refurbishedDetails);
  const accent = isRefurbished ? "#2563EB" : colors.primary;

  const qtyOf = (variantKey) => {
    const item = cart.find((i) => `${i.id || i._id}::${String(i.variantSku || "").trim()}` === `${productId}::${variantKey || ""}`);
    return item ? item.quantity : 0;
  };

  const increment = (variant) => {
    if (!isAuthenticated) {
      closeVariantSelection();
      router.push({ pathname: "/login", params: { from: "/" } });
      return;
    }
    if (!canAddToCart) return;
    const variantKey = String(variant?.sku || variant?.name || "").trim();
    const vStock = typeof variant?.stock === "number" ? variant.stock : Number(selectedProduct?.stock ?? 0);
    const qty = qtyOf(variantKey);
    const maxAllowed = vStock > 0 ? Math.min(vStock, 10) : 0;
    if (vStock <= 0) return toast.error("This variant is currently sold out.");
    if (qty >= vStock) return toast.error(`You cannot add more than available stock (${vStock} units)`);
    if (qty >= maxAllowed) return toast.error(`Maximum allowed order quantity is ${maxAllowed} units per item`);
    if (qty === 0) {
      addToCart({
        ...selectedProduct,
        conditionType: isRefurbished ? "refurbished" : selectedProduct.conditionType || "new",
        variantSku: variantKey,
        variantName: String(variant?.name || "").trim(),
        price: variant.salePrice > 0 && variant.salePrice < variant.price ? variant.salePrice : variant.price,
        originalPrice: variant.price,
      });
    } else updateQuantity(productId, 1, variantKey);
  };
  const decrement = (variant) => {
    const variantKey = String(variant?.sku || variant?.name || "").trim();
    const qty = qtyOf(variantKey);
    if (qty === 1) removeFromCart(productId, variantKey);
    else if (qty > 1) updateQuantity(productId, -1, variantKey);
  };
  const totalSelected = variants.reduce((sum, v) => sum + qtyOf(String(v?.sku || v?.name || "").trim()), 0);

  return (
    <SlideModal dim="rgba(0,0,0,0.5)" visible={isOpen} transparent onRequestClose={closeVariantSelection} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={closeVariantSelection} />
      <View style={[styles.sheet, { paddingBottom: Math.max(16, insets.bottom + 12) }]}>
        <View style={styles.handleWrap}>
          <View style={styles.handle} />
        </View>
        <Pressable onPress={closeVariantSelection} style={styles.close} hitSlop={8} accessibilityLabel="Close">
          <X size={20} color="#64748B" strokeWidth={2.5} />
        </Pressable>
        <ScrollView>
          <View style={[styles.head, { backgroundColor: isRefurbished ? "rgba(239,246,255,0.7)" : "rgba(255,247,237,0.5)" }]}>
            <View style={styles.headIcon}>
              <Package size={42} color="#F97316" strokeWidth={1.6} />
            </View>
            <Text style={styles.headTitle}>Select Variants</Text>
            <Text style={styles.headName}>{selectedProduct.name}</Text>
          </View>

          {!canAddToCart && (
            <View style={styles.warn}>
              <View style={styles.warnIcon}>
                <Clock size={17} color="#E11D48" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.warnTitle}>Quick Delivery Not Available</Text>
                <Text style={styles.warnText}>{deliveryWarning || "This item is only delivered in local areas."}</Text>
              </View>
            </View>
          )}

          <View style={{ paddingHorizontal: 20, paddingVertical: 16, gap: 16 }}>
            {variants.map((variant, index) => {
              const variantKey = String(variant?.sku || variant?.name || "").trim();
              const qty = qtyOf(variantKey);
              const mrp = Number(variant.price || 0);
              const sale = Number(variant.salePrice || 0);
              const effective = sale > 0 && sale < mrp ? sale : mrp;
              const vStock = typeof variant?.stock === "number" ? variant.stock : Number(selectedProduct?.stock ?? 0);
              const maxAllowed = vStock > 0 ? Math.min(vStock, 10) : 0;
              const isMax = qty >= maxAllowed;
              return (
                <View key={variantKey || index} style={styles.row}>
                  <View style={{ flex: 1, paddingRight: 16 }}>
                    <Text numberOfLines={1} style={styles.vName}>{variant.name}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
                      <Text style={styles.vPrice}>{formatPrice(effective)}</Text>
                      {mrp > effective && <Text style={styles.vMrp}>{formatPrice(mrp)}</Text>}
                    </View>
                    {vStock <= 0 ? <Text style={[styles.vStock, { color: "#E11D48" }]}>Sold Out</Text> : vStock <= 2 ? <Text style={[styles.vStock, { color: "#D97706" }]}>{`Hurry, only ${vStock} left!`}</Text> : null}
                  </View>
                  {qty > 0 ? (
                    <View style={[styles.stepper, { backgroundColor: accent }]}>
                      <Pressable onPress={() => decrement(variant)} style={styles.stepBtn} hitSlop={6}>
                        <Minus size={16} color="#fff" strokeWidth={3} />
                      </Pressable>
                      <Text style={styles.stepQty}>{qty}</Text>
                      <Pressable onPress={() => increment(variant)} disabled={isMax} style={[styles.stepBtn, isMax && { opacity: 0.3 }]} hitSlop={6}>
                        <Plus size={16} color="#fff" strokeWidth={3} />
                      </Pressable>
                    </View>
                  ) : vStock <= 0 ? (
                    <View style={[styles.pill, { backgroundColor: "#E2E8F0", borderColor: "#CBD5E1" }]}>
                      <Text style={[styles.pillText, { color: "#64748B" }]}>SOLD OUT</Text>
                    </View>
                  ) : !canAddToCart ? (
                    <View style={[styles.pill, { backgroundColor: "#F1F5F9", borderColor: "#E2E8F0" }]}>
                      <Text style={[styles.pillText, { color: "#94A3B8" }]}>UNAVAILABLE</Text>
                    </View>
                  ) : (
                    <Pressable onPress={() => increment(variant)} style={[styles.addPill, { backgroundColor: isRefurbished ? "#EFF6FF" : colors.brand50, borderColor: isRefurbished ? "#93C5FD" : colors.brand200 }]}>
                      <Text style={[styles.addText, { color: accent }]}>ADD</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
        <View style={styles.bottom}>
          <Pressable
            onPress={() => {
              closeVariantSelection();
              if (totalSelected > 0) router.push("/checkout");
            }}
            style={[styles.cta, { backgroundColor: totalSelected > 0 ? accent : "#F1F5F9" }]}
          >
            <Text style={[styles.ctaText, { color: totalSelected > 0 ? "#fff" : "#64748B" }]}>{totalSelected > 0 ? "Proceed to Checkout" : "Done"}</Text>
          </Pressable>
        </View>
      </View>
    </SlideModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "transparent" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 32, borderTopRightRadius: 32, maxHeight: "90%", overflow: "hidden" },
  handleWrap: { alignItems: "center", paddingTop: 12, paddingBottom: 8 },
  handle: { width: 48, height: 6, borderRadius: 3, backgroundColor: "rgba(203,213,225,0.8)" },
  close: { position: "absolute", top: 16, right: 16, width: 36, height: 36, borderRadius: 18, backgroundColor: "#F1F5F9", alignItems: "center", justifyContent: "center", zIndex: 10 },
  head: { alignItems: "center", paddingTop: 8, paddingBottom: 24, paddingHorizontal: 16 },
  headIcon: { width: 96, height: 96, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.8)", alignItems: "center", justifyContent: "center" },
  headTitle: { fontSize: 20, fontFamily: fonts.black, color: "#1E293B", marginTop: 8, textAlign: "center" },
  headName: { fontSize: 14, fontFamily: fonts.semibold, color: "#64748B", marginTop: 4, textAlign: "center" },
  warn: { marginHorizontal: 20, marginBottom: 12, padding: 12, backgroundColor: "#FFF1F2", borderColor: "#FFE4E6", borderWidth: 1, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  warnIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#FFE4E6", alignItems: "center", justifyContent: "center" },
  warnTitle: { fontSize: 12, fontFamily: fonts.bold, color: "#1E293B" },
  warnText: { fontSize: 11.5, fontFamily: fonts.medium, color: "#64748B", marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", backgroundColor: "#fff", ...{ shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 } },
  vName: { fontSize: 15, fontFamily: fonts.bold, color: "#1E293B" },
  vPrice: { fontSize: 16, fontFamily: fonts.black, color: "#0F172A" },
  vMrp: { fontSize: 12, fontFamily: fonts.semibold, color: "#94A3B8", textDecorationLine: "line-through" },
  vStock: { fontSize: 11, fontFamily: fonts.bold, marginTop: 4 },
  stepper: { flexDirection: "row", alignItems: "center", borderRadius: 999, padding: 4 },
  stepBtn: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  stepQty: { width: 28, textAlign: "center", color: "#fff", fontSize: 14, fontFamily: fonts.bold },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
  addPill: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, borderWidth: 1 },
  addText: { fontSize: 14, fontFamily: fonts.extrabold },
  bottom: { padding: 16, borderTopWidth: 1, borderTopColor: "#F1F5F9", backgroundColor: "#fff" },
  cta: { paddingVertical: 14, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  ctaText: { fontSize: 14, fontFamily: fonts.bold },
});

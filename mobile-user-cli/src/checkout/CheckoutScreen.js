import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { View, Text, Pressable, ScrollView, Modal, BackHandler, StyleSheet, ActivityIndicator } from "react-native";
import { Image } from "../components/Img";
import { useRouter, useLocalSearchParams, useFocusEffect } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, ChevronRight, Home, Phone, Truck, Zap, Star, Plus, Minus, Tag, Sparkles, ShieldCheck, Check, MapPin, Package, AlertTriangle } from "lucide-react-native";
import { useCart } from "../cart/CartContext";
import { useAuth } from "../auth/AuthContext";
import { useLocation } from "../location/LocationContext";
import { useSettings } from "../settings/SettingsContext";
import { customerApi } from "../api/customerApi";
import { useDeliveryDecision } from "../utils/useDeliveryDecision";
import { getCourierDeliveryDateText, resolveItemDeliveryInfo, loadLocalPincodes } from "../utils/delivery";
import { applyCloudinaryTransform } from "../utils/imageUtils";
import { isRefurbishedItem } from "../utils/productUtils";
import { toast } from "../utils/toast";
import { getDirectBuy, clearDirectBuy } from "../cart/directBuy";
import { setCheckoutData } from "./checkoutData";
import AddAddressModal from "../location/AddAddressModal";
import LocationDrawer from "../location/LocationDrawer";
import CouponSheet from "./CouponSheet";
import { fonts } from "../theme";
import SlideModal from "../components/SlideModal";

// Port of customer/pages/CheckoutPage.jsx (phone layout): address, items with delivery estimate, coupons,
// price preview from the server, and Continue to /payment.
const inr = (n) => Number(n || 0).toLocaleString("en-IN");

export default function CheckoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { groceryCart, groceryCartTotal, addToCart, updateQuantity, removeFromCart } = useCart();
  const { user } = useAuth();
  const { settings } = useSettings();
  const appName = settings?.storeName || settings?.brandName || "Anushka Connect";
  const { savedAddresses: locationSavedAddresses, currentLocation, updateLocation } = useLocation();

  // Buy Now item (kept in memory by src/cart/directBuy.js)
  const buyMeta = useRef(getDirectBuy().meta || {}).current;
  const [directBuyItem, setDirectBuyItem] = useState(() => {
    if (String(params.fromBuyNow || "") !== "1") return null;
    const item = getDirectBuy().item;
    return item && !isRefurbishedItem(item) ? item : null;
  });
  const isDirectBuy = Boolean(directBuyItem);
  const cart = useMemo(() => (directBuyItem ? [directBuyItem] : groceryCart), [directBuyItem, groceryCart]);
  const initialFulfillmentParam = buyMeta.initialFulfillmentType || (params.initialFulfillmentType ? String(params.initialFulfillmentType) : "");
  const destinationPincodeParam = buyMeta.destinationPincode || (params.destinationPincode ? String(params.destinationPincode) : "");

  const hasNavigatedToPaymentRef = useRef(false);
  const directBuyProcessedRef = useRef(false);

  // Flipkart style Buy Now back: put the item into the cart so it is not lost, then open its product page.
  const handleBack = useCallback(() => {
    if (isDirectBuy && directBuyItem && !directBuyProcessedRef.current) {
      directBuyProcessedRef.current = true;
      const productToAdd = directBuyItem.productData || { ...directBuyItem, id: directBuyItem.id || directBuyItem._id, _id: directBuyItem.id || directBuyItem._id };
      try {
        addToCart(productToAdd, Number(directBuyItem.quantity || 1), directBuyItem.variantSku || "", { skipDeliveryCheck: true, isRefurbished: directBuyItem.conditionType === "refurbished" });
      } catch {
        // the cart keeps what it has
      }
      clearDirectBuy();
      const target = buyMeta.returnProductUrl || (directBuyItem.slug || directBuyItem.id || directBuyItem._id ? `/product/${directBuyItem.slug || directBuyItem.id || directBuyItem._id}` : "/");
      router.replace(target);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [isDirectBuy, directBuyItem, addToCart, buyMeta, router]);

  // Android back button: same as the arrow, only while this screen is in front
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (hasNavigatedToPaymentRef.current) return false;
        handleBack();
        return true;
      });
      return () => sub.remove();
    }, [handleBack]),
  );

  const cartTotal = useMemo(() => {
    if (directBuyItem) return Number(directBuyItem.price || directBuyItem.salePrice || 0) * Number(directBuyItem.quantity || 1);
    return groceryCartTotal;
  }, [directBuyItem, groceryCartTotal]);

  const [currentAddress, setCurrentAddress] = useState({ type: "Home", name: "", address: "", landmark: "", city: "", state: "", pincode: "", phone: "" });
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [isLocationDrawerOpen, setIsLocationDrawerOpen] = useState(false);
  const [isAddAddressModalOpen, setIsAddAddressModalOpen] = useState(false);
  const [isResolvingAddressCoords, setIsResolvingAddressCoords] = useState(false);
  const [selectedCoupon, setSelectedCoupon] = useState(null);
  const [isCouponModalOpen, setIsCouponModalOpen] = useState(false);
  const [coupons, setCoupons] = useState([]);
  const [manualCode, setManualCode] = useState("");
  const [pricingPreviewState, setPricingPreview] = useState(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const previewDebounceRef = useRef(null);
  const [continuing, setContinuing] = useState(false);

  useEffect(() => {
    loadLocalPincodes(true).catch(() => {});
  }, []);

  useEffect(() => {
    customerApi
      .getActiveCoupons()
      .then((res) => {
        if (res?.data?.success) {
          const list = res.data.result?.coupons || res.data.result || [];
          setCoupons(Array.isArray(list) ? list : []);
        }
      })
      .catch(() => {});
  }, []);

  // Sync the address from the current location or the saved addresses
  useEffect(() => {
    const activeText = currentLocation?.address || currentLocation?.formattedAddress || currentLocation?.name || "";
    let matchingSaved = null;
    if (locationSavedAddresses && locationSavedAddresses.length > 0) {
      if (currentLocation?.addressId) matchingSaved = locationSavedAddresses.find((a) => (a.id || a._id) === currentLocation.addressId);
      if (!matchingSaved && activeText) {
        const norm = activeText.trim().toLowerCase();
        matchingSaved = locationSavedAddresses.find((a) => {
          if (!a.address) return false;
          const aNorm = a.address.trim().toLowerCase();
          return aNorm === norm || norm.includes(aNorm) || aNorm.includes(norm);
        });
      }
    }
    if (matchingSaved) {
      setCurrentAddress({
        id: matchingSaved.id || matchingSaved._id,
        type: matchingSaved.type || matchingSaved.label || "Home",
        name: matchingSaved.name || user?.name || "Customer",
        address: matchingSaved.address || activeText,
        landmark: matchingSaved.landmark || "",
        city: matchingSaved.city || currentLocation?.city || "",
        state: matchingSaved.state || currentLocation?.state || "",
        pincode: matchingSaved.pincode || currentLocation?.pincode || "",
        phone: matchingSaved.phone || user?.phone || "",
        location: matchingSaved.location || null,
      });
      return;
    }
    if (activeText) {
      setCurrentAddress({
        id: currentLocation.addressId || "current-location",
        type: currentLocation.type || currentLocation.label || "Home",
        name: currentLocation.receiverName || user?.name || "Customer",
        address: activeText,
        landmark: currentLocation.landmark || "",
        city: currentLocation.city || "",
        state: currentLocation.state || "",
        pincode: currentLocation.pincode || "",
        phone: currentLocation.phone || user?.phone || "",
        location: currentLocation.latitude && currentLocation.longitude ? { lat: currentLocation.latitude, lng: currentLocation.longitude } : currentLocation.location || null,
      });
      return;
    }
    if (locationSavedAddresses && locationSavedAddresses.length > 0) {
      const def = locationSavedAddresses.find((a) => a.isDefault) || locationSavedAddresses[0];
      if (def) {
        setCurrentAddress({
          id: def.id || def._id,
          type: def.type || def.label || "Home",
          name: def.name || user?.name || "Customer",
          address: def.address || "",
          landmark: def.landmark || "",
          city: def.city || "",
          state: def.state || "",
          pincode: def.pincode || "",
          phone: def.phone || user?.phone || "",
          location: def.location || null,
        });
        updateLocation(
          {
            name: def.address,
            address: def.address,
            formattedAddress: def.address,
            time: "20-35 mins",
            city: def.city || "",
            state: def.state || "",
            pincode: def.pincode || "",
            addressId: def.id || def._id,
            receiverName: def.name,
            phone: def.phone,
            type: def.type || def.label || "Home",
            landmark: def.landmark || "",
            latitude: def.location?.lat ?? null,
            longitude: def.location?.lng ?? null,
          },
          { persist: true, updateSavedHome: false },
        );
      }
    }
  }, [locationSavedAddresses, currentLocation, user, updateLocation]);

  const activeDestinationPincode = currentAddress.pincode || currentLocation?.pincode || destinationPincodeParam || "";
  const { decision: deliveryDecision, loading: isDeliveryDecisionLoading, error: deliveryDecisionError, getItem: getDeliveryItem } = useDeliveryDecision(cart, activeDestinationPincode);
  const isPincodeValid = /^\d{6}$/.test(String(activeDestinationPincode || "").trim());
  const isDeliveryChecking = Boolean(isDeliveryDecisionLoading || (isPincodeValid && !deliveryDecision && !deliveryDecisionError));

  const unserviceableCartItems = useMemo(() => {
    if (!deliveryDecision?.items || !Array.isArray(deliveryDecision.items)) return [];
    return cart.filter((item) => {
      const entry = deliveryDecision.items.find((e) => String(e.productId) === String(item.id || item._id));
      return entry && entry.isDeliverable === false;
    });
  }, [cart, deliveryDecision]);

  const resolvedFulfillmentType = useMemo(() => {
    if (deliveryDecision?.overallFulfillment) {
      return deliveryDecision.overallFulfillment === "LOCAL_RIDERS" || deliveryDecision.overallFulfillment === "LOCAL" ? "LOCAL" : deliveryDecision.overallFulfillment;
    }
    if (deliveryDecision?.items?.length) {
      return deliveryDecision.items.some((i) => i.fulfillmentType === "SHIPROCKET") ? "SHIPROCKET" : "LOCAL";
    }
    return initialFulfillmentParam || directBuyItem?.fulfillmentType || "LOCAL";
  }, [deliveryDecision, initialFulfillmentParam, directBuyItem]);

  const isContinueDisabled = Boolean(isDeliveryChecking || isPreviewLoading || isResolvingAddressCoords || continuing || unserviceableCartItems.length > 0 || !currentAddress.address || !isPincodeValid);

  const previewAddressKey = JSON.stringify({
    checkoutAddress: currentAddress.address,
    checkoutPincode: currentAddress.pincode,
    items: cart.map((item) => [item.id || item._id, item.variantSku, item.quantity]),
    coupon: selectedCoupon?.code,
  });
  const pricingPreview = pricingPreviewState?.__previewKey === previewAddressKey ? pricingPreviewState : null;

  // Server price preview (250 ms debounce)
  useEffect(() => {
    if (cart.length === 0) return undefined;
    clearTimeout(previewDebounceRef.current);
    let alive = true;
    previewDebounceRef.current = setTimeout(async () => {
      setIsPreviewLoading(true);
      try {
        const payload = {
          items: cart.map((item) => ({
            product: item.id || item._id,
            name: item.name,
            variantSku: String(item.variantSku || "").trim(),
            quantity: item.quantity,
            price: item.price,
            image: item.image,
            kitAddons: item.kitAddons || [],
          })),
          address: { address: currentAddress.address, pincode: currentAddress.pincode, city: currentAddress.city, state: currentAddress.state, location: currentAddress.location || null },
          couponCode: selectedCoupon?.code || null,
          couponId: selectedCoupon?._id || selectedCoupon?.id || null,
          tipAmount: 0,
          walletAmount: 0,
        };
        const res = await customerApi.previewCheckoutFinance(payload);
        if (alive && res?.data?.success && res.data.result) setPricingPreview({ ...res.data.result, __previewKey: previewAddressKey });
      } catch {
        // the page falls back to the cart prices
      } finally {
        if (alive) setIsPreviewLoading(false);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(previewDebounceRef.current);
    };
  }, [previewAddressKey, cart, currentAddress, selectedCoupon]);

  const handleApplyCoupon = (coupon) => {
    setSelectedCoupon(coupon);
    setIsCouponModalOpen(false);
    toast.success(`Coupon "${coupon.code}" applied!`);
  };
  const handleApplyManualCode = (code) => {
    if (!code) return;
    const match = coupons.find((c) => String(c.code).trim().toUpperCase() === String(code).trim().toUpperCase());
    if (match) handleApplyCoupon(match);
    else {
      setSelectedCoupon({ code: code.toUpperCase() });
      setIsCouponModalOpen(false);
      toast.success(`Coupon "${code.toUpperCase()}" applied!`);
    }
  };

  const handleItemIncrement = (item) => {
    if (isDirectBuy) setDirectBuyItem((prev) => ({ ...prev, quantity: Math.min(10, (prev.quantity || 1) + 1) }));
    else updateQuantity(item.id || item._id, 1, item.variantSku);
  };
  const handleItemDecrement = (item) => {
    if (isDirectBuy) {
      if ((directBuyItem.quantity || 1) <= 1) {
        toast.info("Minimum 1 item required");
        return;
      }
      setDirectBuyItem((prev) => ({ ...prev, quantity: Math.max(1, (prev.quantity || 1) - 1) }));
    } else if (item.quantity === 1) removeFromCart(item.id || item._id, item.variantSku);
    else updateQuantity(item.id || item._id, -1, item.variantSku);
  };

  const totalMRP = useMemo(() => cart.reduce((acc, item) => acc + Number(item.originalPrice || item.mrp || item.price || 0) * Number(item.quantity || 1), 0), [cart]);
  const totalSellingPrice = useMemo(() => cart.reduce((acc, item) => acc + Number(item.price || item.salePrice || 0) * Number(item.quantity || 1), 0), [cart]);
  const discountOnMRP = Math.max(0, totalMRP - totalSellingPrice);

  const bd = pricingPreview?.breakdown;
  const itemTotal = Number(bd?.productSubtotal ?? pricingPreview?.productSubtotal ?? totalSellingPrice ?? cartTotal);
  const shippingCharges = Number(bd?.deliveryFeeCharged ?? pricingPreview?.deliveryFeeCharged ?? 0);
  const handlingFee = Number(bd?.handlingFeeCharged ?? pricingPreview?.handlingFeeCharged ?? 0);
  const taxAmount = Number(bd?.taxTotal ?? pricingPreview?.taxTotal ?? 0);
  const tipAmount = Number(bd?.tipTotal ?? pricingPreview?.tipTotal ?? 0);
  const discountAmount = Number(bd?.discountTotal ?? pricingPreview?.discountTotal ?? (selectedCoupon ? Math.round(cartTotal * 0.1) : 0));
  const walletAmount = Number(bd?.walletAmount ?? pricingPreview?.walletAmount ?? 0);
  const customFees = Array.isArray(bd?.customFees) ? bd.customFees : Array.isArray(pricingPreview?.customFees) ? pricingPreview.customFees : [];
  const finalAmountToPay = Number(bd?.grandTotal ?? pricingPreview?.grandTotal ?? Math.max(0, itemTotal + shippingCharges + handlingFee + taxAmount + tipAmount - discountAmount - walletAmount));
  const totalSavings = discountOnMRP + discountAmount;

  const displayName = currentAddress.name || user?.name || "Customer";
  const displayPhone = currentAddress.phone || user?.phone || "";
  const displayAddress =
    currentAddress.address || (currentAddress.city ? `${currentAddress.city}, ${currentAddress.state} - ${currentAddress.pincode}` : "") || "Please select or add a delivery address";

  const hasMixedFulfillment = useMemo(() => {
    if (isDeliveryChecking || cart.length <= 1) return false;
    let hasQuick = false;
    let hasCourier = false;
    for (const item of cart) {
      const previewItem = pricingPreview?.items?.find((p) => String(p.product || p.productId || p._id) === String(item.id || item._id));
      const info = resolveItemDeliveryInfo(item, { itemDecision: getDeliveryItem(item), previewItem, destinationPincode: activeDestinationPincode, defaultFulfillment: resolvedFulfillmentType });
      if (info.isQuick) hasQuick = true;
      else hasCourier = true;
    }
    return hasQuick && hasCourier;
  }, [cart, deliveryDecision, pricingPreview, activeDestinationPincode, resolvedFulfillmentType, isDeliveryChecking]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectSavedAddress = (addr) => {
    setIsResolvingAddressCoords(true);
    const updated = {
      id: addr.id || addr._id,
      type: addr.type || addr.label || "Home",
      name: addr.name || displayName,
      address: addr.address || "",
      landmark: addr.landmark || "",
      city: addr.city || "",
      state: addr.state || "",
      pincode: addr.pincode || "",
      phone: addr.phone || displayPhone,
      location: addr.location || null,
    };
    setCurrentAddress(updated);
    setIsAddressModalOpen(false);
    setIsResolvingAddressCoords(false);
    updateLocation(
      {
        name: updated.address,
        address: updated.address,
        formattedAddress: updated.address,
        fullAddress: updated.address,
        time: "20-35 mins",
        city: updated.city,
        state: updated.state,
        pincode: updated.pincode,
        addressId: updated.id,
        receiverName: updated.name,
        phone: updated.phone,
        type: updated.type,
        landmark: updated.landmark,
        latitude: updated.location?.lat ?? null,
        longitude: updated.location?.lng ?? null,
      },
      { persist: true, updateSavedHome: false },
    );
    toast.success(`Delivering to ${addr.name || addr.type || addr.label || "Address"}`);
  };

  const handleContinueToPayment = () => {
    if (continuing) return;
    if (isDeliveryChecking) return toast.info("Please wait while we verify delivery options for your address.");
    if (isPreviewLoading) return toast.info("Updating order pricing, please wait a moment.");
    if (!currentAddress.address || currentAddress.address.trim() === "") {
      toast.error("Please provide a valid delivery address before proceeding.");
      setIsAddressModalOpen(true);
      return;
    }
    if (!/^\d{6}$/.test(String(currentAddress.pincode || "").trim())) {
      toast.error("Please enter a valid 6-digit delivery pincode.");
      setIsAddressModalOpen(true);
      return;
    }
    if (unserviceableCartItems.length > 0) return toast.error("Please remove undeliverable items before proceeding.");
    setContinuing(true);
    hasNavigatedToPaymentRef.current = true;
    setCheckoutData({
      orderAddress: currentAddress,
      currentAddress,
      displayName,
      displayPhone,
      displayAddress,
      cart,
      directBuyItem: isDirectBuy ? directBuyItem : null,
      pricingPreview,
      cartTotal,
      itemTotal,
      finalAmountToPay,
      discountAmount,
      couponDiscount: discountAmount,
      discountOnMRP,
      totalMRP,
      totalSavings,
      handlingFee,
      platformFee: handlingFee,
      shippingCharges,
      deliveryFee: shippingCharges,
      taxAmount,
      taxTotal: taxAmount,
      tipAmount,
      walletAmount,
      selectedCoupon,
      selectedTimeSlot: "now",
      walletAmountToUse: walletAmount,
      resolvedFulfillmentType,
    });
    router.push("/payment");
    // the page stays mounted under /payment; allow Continue again when the customer comes back
    setTimeout(() => {
      setContinuing(false);
      hasNavigatedToPaymentRef.current = false;
    }, 1500);
  };

  if (cart.length === 0) {
    return (
      <View style={[styles.emptyRoot, { paddingTop: insets.top }]}>
        <View style={styles.emptyIcon}>
          <Package size={32} color="#94A3B8" />
        </View>
        <Text style={styles.emptyTitle}>Your cart is empty</Text>
        <Text style={styles.emptyText}>Explore our trending catalog and add items to your cart or select Buy Now.</Text>
        <Pressable onPress={() => router.replace("/")} style={styles.exploreBtn}>
          <Text style={styles.exploreText}>Explore Catalog</Text>
        </Pressable>
      </View>
    );
  }

  const checkingLabel = isDeliveryChecking ? "Checking Delivery..." : isPreviewLoading ? "Updating Price..." : isResolvingAddressCoords ? "Locating..." : null;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable onPress={handleBack} hitSlop={8} style={{ padding: 4, marginLeft: -4 }} accessibilityLabel="Go Back">
            <ChevronLeft size={20} color="#1E293B" strokeWidth={2.2} />
          </Pressable>
          <Text style={styles.headerTitle}>Confirm details</Text>
        </View>
        <View style={styles.stepper}>
          <View style={styles.step}>
            <View style={[styles.dot, { backgroundColor: "#2563EB" }]}>
              <Check size={11} color="#FFFFFF" strokeWidth={3} />
            </View>
            <Text style={[styles.stepLabel, { color: "#334155", fontFamily: fonts.semibold }]}>Address</Text>
          </View>
          <View style={[styles.line, { backgroundColor: "#2563EB" }]} />
          <View style={styles.step}>
            <View style={[styles.dot, { backgroundColor: "#2563EB" }]}>
              <Text style={styles.dotText}>2</Text>
            </View>
            <Text style={[styles.stepLabel, { color: "#1E3A8A", fontFamily: fonts.bold }]}>Confirm details</Text>
          </View>
          <View style={[styles.line, { backgroundColor: "#E2E8F0" }]} />
          <View style={styles.step}>
            <View style={[styles.dot, { backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: "#CBD5E1" }]}>
              <Text style={[styles.dotText, { color: "#94A3B8" }]}>3</Text>
            </View>
            <Text style={[styles.stepLabel, { color: "#94A3B8", fontFamily: fonts.medium }]}>Payment</Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 150 + insets.bottom, gap: 10 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 8 }}>
          <Text style={styles.h2}>Delivering to</Text>
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                <Home size={15} color="#1E293B" />
                <Text style={styles.name} numberOfLines={1}>
                  {displayName}
                </Text>
              </View>
              <Pressable onPress={() => setIsAddressModalOpen(true)} hitSlop={8}>
                <Text style={styles.change}>Change</Text>
              </Pressable>
            </View>
            <Text style={styles.addr}>{displayAddress}</Text>
            {!!displayPhone && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 2 }}>
                <Phone size={13} color="#64748B" />
                <Text style={styles.phone}>{displayPhone}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={[styles.card, { gap: 10 }]}>
          {hasMixedFulfillment && (
            <View style={styles.mixed}>
              <Sparkles size={16} color="#2563EB" style={{ marginTop: 2 }} />
              <Text style={styles.mixedText}>
                <Text style={{ fontFamily: fonts.bold }}>Multi-Seller Order:</Text> Products will arrive in separate packages — Quick Commerce items in 20-25 mins and Courier items by {getCourierDeliveryDateText(new Date(), 4)}.
              </Text>
            </View>
          )}
          {cart.map((item, idx) => {
            const original = Number(item.originalPrice || item.mrp || 0);
            const selling = Number(item.salePrice || item.price || 0);
            const discount = original > selling ? Math.round(((original - selling) / original) * 100) : null;
            const itemDecision = getDeliveryItem(item);
            const previewItem = pricingPreview?.items?.find((p) => String(p.product || p.productId || p._id) === String(item.id || item._id));
            const info = resolveItemDeliveryInfo(item, { itemDecision, previewItem, destinationPincode: activeDestinationPincode, defaultFulfillment: resolvedFulfillmentType });
            return (
              <View key={item.id || item._id || idx} style={{ gap: 12 }}>
                <View style={{ flexDirection: "row", gap: 14 }}>
                  <View style={styles.thumb}>
                    {item.image ? <Image source={{ uri: applyCloudinaryTransform(item.image, "f_auto,q_auto,w_240") }} style={{ width: 56, height: 56 }} contentFit="contain" /> : <Package size={24} color="#94A3B8" />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    {!!discount && <Text style={styles.topDiscount}>Top Discount of the Sale</Text>}
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {!!(item.variantName || item.unit) && <Text style={styles.itemVariant}>{item.variantName ? `Size: ${item.variantName}` : `Unit: ${item.unit}`}</Text>}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
                      <View style={styles.rating}>
                        <Text style={styles.ratingText}>{item.rating || 4.2}</Text>
                        <Star size={9} color="#FFFFFF" fill="#FFFFFF" />
                      </View>
                      <Text style={styles.ratingCount}>(78)</Text>
                    </View>
                    <View style={styles.priceRow}>
                      {!!discount && <Text style={styles.discount}>↓{discount}%</Text>}
                      {original > selling && <Text style={styles.strike}>₹{inr(original)}</Text>}
                      <Text style={styles.sell}>₹{inr(selling)}</Text>
                    </View>
                    <View style={styles.qtyBox}>
                      <Pressable onPress={() => handleItemDecrement(item)} style={styles.qtyBtn} hitSlop={4}>
                        <Minus size={13} color="#334155" strokeWidth={2.5} />
                      </Pressable>
                      <Text style={styles.qty}>{item.quantity}</Text>
                      <Pressable onPress={() => handleItemIncrement(item)} style={styles.qtyBtn} hitSlop={4}>
                        <Plus size={13} color="#334155" strokeWidth={2.5} />
                      </Pressable>
                    </View>
                  </View>
                </View>

                {isDeliveryChecking ? (
                  <View style={[styles.delivRow, { backgroundColor: "rgba(255,251,235,0.7)", borderColor: "rgba(253,230,138,0.7)", borderWidth: 1 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                      <ActivityIndicator size="small" color="#D97706" />
                      <Text style={{ fontSize: 12, fontFamily: fonts.semibold, color: "#451A03" }}>Checking delivery options...</Text>
                    </View>
                    <Text style={[styles.pill, { color: "#92400E", backgroundColor: "#FEF3C7", borderColor: "#FCD34D" }]}>VERIFYING</Text>
                  </View>
                ) : itemDecision && itemDecision.isDeliverable === false ? (
                  <View style={[styles.delivRow, { backgroundColor: "rgba(255,241,242,0.8)", borderColor: "rgba(254,205,211,0.6)", borderWidth: 1 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <AlertTriangle size={14} color="#E11D48" />
                      <Text style={{ fontSize: 12, fontFamily: fonts.bold, color: "#881337", flexShrink: 1 }}>Not deliverable to {activeDestinationPincode || "this address"}</Text>
                    </View>
                    <Text style={[styles.pill, { color: "#BE123C", backgroundColor: "#FFE4E6", borderColor: "#FECDD3" }]}>Unavailable</Text>
                  </View>
                ) : info.isQuick ? (
                  <View style={[styles.delivRow, styles.delivBorder]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <Zap size={14} color="#F59E0B" fill="#F59E0B" />
                      <Text style={{ fontSize: 12.5, fontFamily: fonts.medium, color: "#047857", flexShrink: 1 }}>
                        Delivery in <Text style={{ fontFamily: fonts.bold, color: "#022C22" }}>{info.estimateText}</Text>
                      </Text>
                    </View>
                    <Text style={[styles.pill, { color: "#065F46", backgroundColor: "#ECFDF5", borderColor: "rgba(167,243,208,0.8)" }]}>⚡ Quick Commerce</Text>
                  </View>
                ) : (
                  <View style={[styles.delivRow, styles.delivBorder]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <Truck size={14} color="#2563EB" />
                      <Text style={{ fontSize: 12.5, fontFamily: fonts.medium, color: "#334155", flexShrink: 1 }}>
                        Delivery by <Text style={{ fontFamily: fonts.bold, color: "#0F172A" }}>{info.estimateText}</Text>
                      </Text>
                    </View>
                    <Text style={[styles.pill, { color: "#1D4ED8", backgroundColor: "#EFF6FF", borderColor: "rgba(191,219,254,0.8)" }]}>📦 Standard Courier</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.savings}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={styles.wow}>WOW!</Text>
            <Text style={styles.savingsTitle}>Savings zone</Text>
          </View>
          <Pressable onPress={() => setIsCouponModalOpen(true)} style={styles.couponBtn}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              <Tag size={16} color="#2563EB" />
              <Text style={styles.couponText} numberOfLines={1}>
                {selectedCoupon ? `Coupon Applied: ${selectedCoupon.code}` : "View all coupons and offers"}
              </Text>
            </View>
            <ChevronRight size={16} color="#94A3B8" />
          </Pressable>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={styles.h2}>Price Details</Text>
          <View style={[styles.card, { gap: 8 }]}>
            <PriceRow label="ITEM TOTAL" value={`₹${itemTotal}`} />
            <PriceRow
              label="SHIPPING CHARGES"
              value={pricingPreview ? (shippingCharges === 0 ? "FREE" : `₹${shippingCharges}`) : isPreviewLoading ? "Calculating..." : "FREE"}
              green={!(shippingCharges > 0)}
            />
            <PriceRow label="HANDLING FEE" value={`₹${handlingFee}`} />
            <PriceRow label="TAX" value={`₹${taxAmount}`} />
            {tipAmount > 0 && <PriceRow label="DELIVERY TIP" value={`₹${tipAmount}`} />}
            {discountAmount > 0 && <PriceRow label={`COUPON DISCOUNT ${selectedCoupon?.code ? `(${selectedCoupon.code})` : ""}`} value={`-₹${discountAmount}`} accent />}
            {walletAmount > 0 && <PriceRow label="WALLET APPLIED" value={`-₹${walletAmount}`} accent />}
            {customFees.map((fee, i) => (
              <PriceRow key={i} label={String(fee.label || fee.name || "").toUpperCase()} value={`₹${fee.amount}`} />
            ))}
            <View style={styles.totalRow}>
              <View>
                <Text style={styles.totalLabel}>TOTAL PAYABLE</Text>
                <Text style={styles.secure}>SAFE & SECURE PAYMENT</Text>
              </View>
              <Text style={styles.totalValue}>₹{finalAmountToPay}</Text>
            </View>
            {totalSavings > 0 && (
              <View style={styles.savePill}>
                <Sparkles size={15} color="#059669" />
                <Text style={styles.savePillText}>You'll Save ₹{totalSavings} on this order</Text>
              </View>
            )}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 4 }}>
          <ShieldCheck size={28} color="#94A3B8" />
          <Text style={styles.trust}>Safe and secure payments. Easy returns. 100% Authentic products.</Text>
        </View>
        <Text style={styles.legal}>
          By proceeding, you confirm that you're above 18 years of age and you agree to {appName}'s{" "}
          <Text style={styles.link} onPress={() => router.push("/terms")}>
            Terms of Use
          </Text>{" "}
          and{" "}
          <Text style={styles.link} onPress={() => router.push("/privacy")}>
            Privacy Policy
          </Text>
        </Text>
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: 12 + insets.bottom }]}>
        {totalSavings > 0 && (
          <View style={styles.saveStrip}>
            <Text style={styles.saveStripText}>You'll save ₹{totalSavings} on this order</Text>
          </View>
        )}
        <View style={styles.bottomRow}>
          <View>
            {totalMRP > finalAmountToPay && <Text style={styles.bottomStrike}>₹{totalMRP}</Text>}
            <Text style={styles.bottomTotal}>₹{finalAmountToPay}</Text>
          </View>
          <Pressable onPress={handleContinueToPayment} disabled={isContinueDisabled} style={[styles.continue, isContinueDisabled ? styles.continueOff : styles.continueOn]}>
            {checkingLabel ? (
              <>
                <ActivityIndicator size="small" color="#64748B" />
                <Text style={[styles.continueText, { color: "#94A3B8" }]} numberOfLines={1}>
                  {checkingLabel}
                </Text>
              </>
            ) : (
              <Text style={[styles.continueText, { color: isContinueDisabled ? "#94A3B8" : "#0F172A" }]}>Continue</Text>
            )}
          </Pressable>
        </View>
      </View>

      <SlideModal dim="rgba(0,0,0,0.5)" visible={isAddressModalOpen} transparent onRequestClose={() => setIsAddressModalOpen(false)} statusBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setIsAddressModalOpen(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Select Delivery Address</Text>
            <Text style={styles.sheetDesc}>Choose an address for your order.</Text>
            <ScrollView style={{ maxHeight: 360, marginTop: 12 }} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
              {!locationSavedAddresses || locationSavedAddresses.length === 0 ? (
                <View style={{ padding: 24, alignItems: "center" }}>
                  <MapPin size={24} color="#94A3B8" />
                  <Text style={{ marginTop: 8, fontSize: 12, fontFamily: fonts.regular, color: "#64748B" }}>No saved addresses yet.</Text>
                </View>
              ) : (
                locationSavedAddresses.map((addr) => {
                  const selected = currentAddress.id === (addr.id || addr._id);
                  return (
                    <Pressable key={addr.id || addr._id} onPress={() => handleSelectSavedAddress(addr)} disabled={isResolvingAddressCoords} style={[styles.addrCard, selected ? styles.addrOn : styles.addrOff]}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 }}>
                        <Text style={styles.addrName}>{addr.name || displayName}</Text>
                        <Text style={styles.addrType}>{String(addr.type || "Address").toUpperCase()}</Text>
                      </View>
                      <Text style={styles.addrText}>{addr.address}</Text>
                      <Text style={styles.addrPhone}>Phone: {addr.phone || displayPhone}</Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
            <View style={{ paddingTop: 8, marginTop: 8, borderTopWidth: 1, borderTopColor: "#F1F5F9", gap: 8 }}>
              <Pressable
                onPress={() => {
                  setIsAddressModalOpen(false);
                  setIsLocationDrawerOpen(true);
                }}
                style={styles.searchLoc}
              >
                <MapPin size={15} color="#2563EB" />
                <Text style={styles.searchLocText}>Search or Use Current Location</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setIsAddressModalOpen(false);
                  setIsAddAddressModalOpen(true);
                }}
                style={styles.addNew}
              >
                <Text style={styles.addNewText}>+ Add New Address</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </SlideModal>

      <LocationDrawer isOpen={isLocationDrawerOpen} onClose={() => setIsLocationDrawerOpen(false)} />
      <AddAddressModal
        isOpen={isAddAddressModalOpen}
        onClose={() => setIsAddAddressModalOpen(false)}
        onAddressSaved={(newAddr) => {
          setIsAddAddressModalOpen(false);
          if (newAddr) handleSelectSavedAddress(newAddr);
        }}
      />
      <CouponSheet
        coupons={coupons}
        selectedCoupon={selectedCoupon}
        manualCode={manualCode}
        onApplyCoupon={handleApplyCoupon}
        onManualCodeChange={setManualCode}
        isOpen={isCouponModalOpen}
        onOpenChange={setIsCouponModalOpen}
        onApplyManualCode={handleApplyManualCode}
      />
    </View>
  );
}

function PriceRow({ label, value, green, accent }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={[styles.priceLabel, accent && { color: "#047857" }]}>{label}</Text>
      <Text style={[styles.priceValue, (green || accent) && { color: "#047857", fontFamily: green ? fonts.bold : fonts.medium }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7FA" },
  emptyRoot: { flex: 1, backgroundColor: "#F5F7FA", alignItems: "center", justifyContent: "center", padding: 24 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#F1F5F9", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontFamily: fonts.bold, color: "#0F172A", marginBottom: 4 },
  emptyText: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B", marginBottom: 24, maxWidth: 280, textAlign: "center" },
  exploreBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 12, backgroundColor: "#000000" },
  exploreText: { fontSize: 12, fontFamily: fonts.bold, color: "#FFFFFF" },
  header: { backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#F1F5F9", elevation: 2 },
  headerRow: { paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { fontSize: 15, fontFamily: fonts.bold, color: "#0F172A" },
  stepper: { paddingHorizontal: 24, paddingBottom: 8, paddingTop: 2, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  step: { alignItems: "center", gap: 4 },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dotText: { fontSize: 10.5, fontFamily: fonts.bold, color: "#FFFFFF" },
  stepLabel: { fontSize: 10 },
  line: { flex: 1, height: 2, marginTop: 9, marginHorizontal: 6 },
  h2: { fontSize: 13, fontFamily: fonts.bold, color: "#0F172A" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { fontSize: 13, fontFamily: fonts.bold, color: "#0F172A", flexShrink: 1 },
  change: { fontSize: 12, fontFamily: fonts.bold, color: "#2563EB" },
  addr: { fontSize: 11.5, fontFamily: fonts.regular, color: "#475569", lineHeight: 18 },
  phone: { fontSize: 11.5, fontFamily: fonts.medium, color: "#334155" },
  mixed: { backgroundColor: "rgba(239,246,255,0.7)", borderWidth: 1, borderColor: "rgba(191,219,254,0.7)", borderRadius: 12, padding: 12, flexDirection: "row", gap: 10 },
  mixedText: { flex: 1, fontSize: 12, fontFamily: fonts.regular, color: "#172554", lineHeight: 19 },
  thumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: "#F1F5F9", borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  topDiscount: { fontSize: 11.5, fontFamily: fonts.bold, color: "#047857", marginBottom: 2 },
  itemName: { fontSize: 12.5, fontFamily: fonts.semibold, color: "#0F172A" },
  itemVariant: { fontSize: 11, fontFamily: fonts.medium, color: "#64748B", marginTop: 2 },
  rating: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: "#047857" },
  ratingText: { fontSize: 10, fontFamily: fonts.bold, color: "#FFFFFF" },
  ratingCount: { fontSize: 11, fontFamily: fonts.medium, color: "#94A3B8" },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" },
  discount: { fontSize: 11.5, fontFamily: fonts.bold, color: "#047857" },
  strike: { fontSize: 13, fontFamily: fonts.regular, color: "#94A3B8", textDecorationLine: "line-through" },
  sell: { fontSize: 14, fontFamily: fonts.bold, color: "#0F172A" },
  qtyBox: { marginTop: 8, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderRadius: 8, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF", overflow: "hidden" },
  qtyBtn: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  qty: { width: 24, textAlign: "center", fontSize: 11, fontFamily: fonts.bold, color: "#0F172A" },
  delivRow: { paddingTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderRadius: 12 },
  delivBorder: { borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  pill: { fontSize: 10.5, fontFamily: fonts.bold, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  savings: { backgroundColor: "rgba(239,246,255,0.7)", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "rgba(191,219,254,0.7)", gap: 6 },
  wow: { fontSize: 11, fontFamily: fonts.black, letterSpacing: 0.8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, backgroundColor: "#2563EB", color: "#FFFFFF", overflow: "hidden" },
  savingsTitle: { fontSize: 14, fontFamily: fonts.bold, color: "#172554" },
  couponBtn: { backgroundColor: "#FFFFFF", borderRadius: 8, padding: 10, borderWidth: 1, borderColor: "#DBEAFE", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  couponText: { fontSize: 13, fontFamily: fonts.semibold, color: "#1E293B", flexShrink: 1 },
  priceLabel: { fontSize: 13.5, fontFamily: fonts.medium, color: "#475569", flexShrink: 1 },
  priceValue: { fontSize: 13.5, fontFamily: fonts.medium, color: "#0F172A" },
  totalRow: { borderTopWidth: 1, borderTopColor: "#F1F5F9", paddingTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  totalLabel: { fontSize: 15, fontFamily: fonts.bold, color: "#0F172A" },
  secure: { fontSize: 10, fontFamily: fonts.semibold, color: "#94A3B8", letterSpacing: 0.8 },
  totalValue: { fontSize: 18, fontFamily: fonts.black, color: "#0F172A" },
  savePill: { backgroundColor: "#ECFDF5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: "rgba(167,243,208,0.8)", flexDirection: "row", alignItems: "center", gap: 8 },
  savePillText: { fontSize: 12.5, fontFamily: fonts.bold, color: "#065F46" },
  trust: { flex: 1, fontSize: 12, fontFamily: fonts.regular, color: "#64748B", lineHeight: 17 },
  legal: { fontSize: 11, fontFamily: fonts.regular, color: "#94A3B8", paddingHorizontal: 8, lineHeight: 17 },
  link: { color: "#2563EB", textDecorationLine: "underline" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "rgba(226,232,240,0.9)", elevation: 16 },
  saveStrip: { backgroundColor: "#ECFDF5", borderBottomWidth: 1, borderBottomColor: "#D1FAE5", paddingVertical: 4, alignItems: "center" },
  saveStripText: { fontSize: 11, fontFamily: fonts.bold, color: "#065F46" },
  bottomRow: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  bottomStrike: { fontSize: 11, fontFamily: fonts.regular, color: "#94A3B8", textDecorationLine: "line-through" },
  bottomTotal: { fontSize: 16, fontFamily: fonts.black, color: "#0F172A" },
  continue: { flex: 1, maxWidth: 180, paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  continueOn: { backgroundColor: "#FFC200", elevation: 3 },
  continueOff: { backgroundColor: "#E2E8F0" },
  continueText: { fontSize: 13.5, fontFamily: fonts.extrabold },
  backdrop: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  sheetTitle: { fontSize: 18, fontFamily: fonts.semibold, color: "#0F172A" },
  sheetDesc: { fontSize: 14, fontFamily: fonts.regular, color: "#64748B", marginTop: 2 },
  addrCard: { padding: 16, borderRadius: 16, borderWidth: 2 },
  addrOn: { borderColor: "#2563EB", backgroundColor: "rgba(239,246,255,0.6)" },
  addrOff: { borderColor: "#F1F5F9", backgroundColor: "#FFFFFF" },
  addrName: { fontSize: 13.5, fontFamily: fonts.bold, color: "#0F172A" },
  addrType: { fontSize: 10, fontFamily: fonts.bold, letterSpacing: 0.8, color: "#334155", backgroundColor: "#F1F5F9", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, overflow: "hidden" },
  addrText: { fontSize: 12, fontFamily: fonts.regular, color: "#475569", lineHeight: 19 },
  addrPhone: { fontSize: 12, fontFamily: fonts.medium, color: "#64748B", marginTop: 4 },
  searchLoc: { paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  searchLocText: { fontSize: 12, fontFamily: fonts.bold, color: "#334155" },
  addNew: { paddingVertical: 10, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: "#2563EB", alignItems: "center" },
  addNewText: { fontSize: 12, fontFamily: fonts.bold, color: "#2563EB" },
});

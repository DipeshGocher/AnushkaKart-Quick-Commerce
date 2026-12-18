import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, FlatList, Modal, Share, ActivityIndicator, StyleSheet, useWindowDimensions, BackHandler } from "react-native";
import { Image } from "../components/Img";
import LinearGradient from "react-native-linear-gradient";
import { StatusBar } from "../components/AppStatusBar";
import { useRouter, useLocalSearchParams } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Search, ShoppingCart, Heart, Share2, Zap, AlertTriangle, ChevronRight, ChevronDown, ChevronUp, Minus, Plus, Ban, Star, X, Calculator } from "lucide-react-native";
import { useCart } from "../cart/CartContext";
import { useWishlist } from "../cart/WishlistContext";
import { useAuth } from "../auth/AuthContext";
import { useLocation } from "../location/LocationContext";
import { useDeliveryEligibility } from "../utils/delivery";
import { customerApi } from "../api/customerApi";
import { SITE_URL } from "../config";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../utils/imageUtils";
import { formatPrice, resolveVariantStock, lineImageFor } from "../utils/productUtils";
import { isMatrixProduct, defaultVariant, phoneAxes, phoneTitleSuffix } from "../utils/variantMatrix";
import { iconForSpec } from "../utils/specIcons";
import { loadEmiHeaders, isFinanceHeader } from "../utils/emiHeaders";
import { toast } from "../utils/toast";
import { setDirectBuy } from "../cart/directBuy";
import { getCachedProduct, cacheProduct } from "./openProduct";
import { cleanDescription, reviewDate, trustIcon, resolveTrustBadges } from "./productDetailUtils";
import { BrandStoreLink, RefurbishedInfo } from "./BrandStoreLink";
import VariantOptionPicker from "./VariantOptionPicker";
import DeliveryDetailsCard from "./DeliveryDetailsCard";
import { useSettings } from "../settings/SettingsContext";
import PhoneVariantPicker from "./PhoneVariantPicker";
import ProductCard from "../components/ProductCard";
import ImageLightbox from "../components/ImageLightbox";
import FinanceCalculatorModal from "../finance/FinanceCalculatorModal";
import { fonts } from "../theme";

// Native port of customer/components/shared/ProductDetailSheet.jsx (the phone layout of the sheet).

// The web sheet takes the colour of the home header; the app header starts with this blue.
const HEADER_COLOR = "#0A24AC";

const pickDefaultVariant = (p) => (isMatrixProduct(p) ? defaultVariant(p) : (p?.variants || [])[0] || null);
const sameVariant = (a, b) =>
  (a?.sku && b?.sku && String(a.sku).trim().toLowerCase() === String(b.sku).trim().toLowerCase()) ||
  (a?.name && b?.name && String(a.name).trim().toLowerCase() === String(b.name).trim().toLowerCase());
const initialVariantOf = (p) => (p && Array.isArray(p.variants) && p.variants.length > 0 ? pickDefaultVariant(p) : null);

const extendedProductMemoryCache = new Map();
const reviewsMemoryCache = new Map();
const similarProductsMemoryCache = new Map();

function CollapseCard({ title, open, onToggle, children }) {
  return (
    <View style={styles.card}>
      <Pressable onPress={onToggle} style={styles.cardHead}>
        <View style={{ flex: 1, paddingRight: 12 }}>{title}</View>
        {open ? <ChevronUp size={20} color="#475569" /> : <ChevronDown size={20} color="#475569" />}
      </Pressable>
      {open && children}
    </View>
  );
}

export default function ProductDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const { id: rawId } = useLocalSearchParams();
  const idParam = String(Array.isArray(rawId) ? rawId[0] : rawId || "");

  const { cart, cartCount, groceryCartCount, refurbishedCartCount, addToCart, updateQuantity, removeFromCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const { isAuthenticated } = useAuth();
  const { currentLocation } = useLocation();
  const { settings } = useSettings();

  const cached = getCachedProduct(idParam);
  const [extendedProduct, setExtendedProduct] = useState(() => extendedProductMemoryCache.get(idParam) || null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [fullFailed, setFullFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const selectedProduct = cached || extendedProduct; // known at once (list card) or after the full load
  const activeProduct = extendedProduct || selectedProduct;
  // A short copy (wishlist, older list cards) has variants but not the variant options. Showing it would open the old
  // "SELECT VARIANT" layout for a moment, so wait for the full product (one design only); if it cannot load, show what we have.
  const summaryOnly = !extendedProduct && !!selectedProduct && Array.isArray(selectedProduct.variants) && selectedProduct.variants.length > 0 && !(Array.isArray(selectedProduct.variantOptions) && selectedProduct.variantOptions.length > 0);
  const awaitingFull = summaryOnly; // (also when the full load failed: the old layout is never shown, a Try again card is)

  const [selectedVariant, setSelectedVariant] = useState(() => initialVariantOf(extendedProductMemoryCache.get(idParam) || cached));
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const activeImageIndexRef = useRef(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [emiHeaders, setEmiHeaders] = useState(null);
  const [showFinance, setShowFinance] = useState(false);
  const [reviews, setReviews] = useState(() => reviewsMemoryCache.get(idParam) || []);
  const [reviewLoading, setReviewLoading] = useState(!reviewsMemoryCache.has(idParam));
  const [isReviewsOpen, setIsReviewsOpen] = useState(true);
  const [previewReviewImage, setPreviewReviewImage] = useState(null);
  const [similarProducts, setSimilarProducts] = useState([]);
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(null); // null = closed, unless there are no More Details
  const [isMoreDetailsOpen, setIsMoreDetailsOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const carouselRef = useRef(null);
  const locRef = useRef(currentLocation);
  locRef.current = currentLocation;

  const { canAddToCart, warning: deliveryWarning, fulfillmentType, customerPincode } = useDeliveryEligibility(activeProduct);

  // Load the full product (the customer location is needed for the shop distance rule)
  useEffect(() => {
    if (!idParam) return undefined;
    let alive = true;
    const loc = locRef.current;
    const hasLoc = Number.isFinite(loc?.latitude) && Number.isFinite(loc?.longitude);
    const load = () => customerApi.getProductById(idParam, hasLoc ? { lat: loc.latitude, lng: loc.longitude } : {});
    // one quiet retry: a single failed request must not leave the short (old looking) copy on screen
    load()
      .catch(() => new Promise((resolve) => setTimeout(resolve, 1200)).then(() => (alive ? load() : null)))
      .then((res) => {
        if (!res) return;
        if (!alive) return;
        if (res.data?.success && res.data.result) {
          const full = res.data.result;
          extendedProductMemoryCache.set(idParam, full);
          cacheProduct(full);
          setExtendedProduct(full);
          if (Array.isArray(full.variants) && full.variants.length > 0) {
            setSelectedVariant((prev) => {
              if (!prev) return pickDefaultVariant(full);
              return full.variants.find((v) => sameVariant(v, prev)) || pickDefaultVariant(full);
            });
          }
        } else {
          setFullFailed(true);
          if (!getCachedProduct(idParam)) setLoadFailed(true);
        }
      })
      .catch(() => {
        if (!alive) return;
        setFullFailed(true);
        if (!getCachedProduct(idParam) && !extendedProductMemoryCache.has(idParam)) setLoadFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [idParam, reloadKey]);

  const productId = String(activeProduct?._id || activeProduct?.id || "");

  // Reviews + similar products are loaded a little later so the page opens smoothly (web: 180 ms).
  useEffect(() => {
    if (!productId) return undefined;
    const catId = activeProduct?.categoryId?._id || activeProduct?.categoryId || activeProduct?.headerId?._id || activeProduct?.headerId;
    const simKey = `${catId || "all"}:${productId}`;
    if (similarProductsMemoryCache.has(simKey)) setSimilarProducts(similarProductsMemoryCache.get(simKey));
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await customerApi.getProductReviews(productId);
        if (alive && res.data?.success) {
          const list = res.data.results || res.data.result || [];
          const arr = Array.isArray(list) ? list : [];
          reviewsMemoryCache.set(productId, arr);
          setReviews(arr);
        }
      } catch {
        // keep what we have
      } finally {
        if (alive) setReviewLoading(false);
      }
      if (!catId || !alive) return;
      try {
        const loc = locRef.current;
        const params = { limit: 15, categoryId: catId };
        if (loc?.latitude && loc?.longitude) {
          params.lat = loc.latitude;
          params.lng = loc.longitude;
        }
        const res = await customerApi.getProducts(params);
        let items = [];
        if (res.data?.success) {
          const raw = res.data.results || res.data.result?.items || res.data.result || [];
          items = (Array.isArray(raw) ? raw : []).filter((p) => String(p._id || p.id) !== productId);
        }
        if (items.length < 2 && activeProduct?.headerId) {
          const hId = activeProduct.headerId?._id || activeProduct.headerId;
          const hRes = await customerApi.getProducts({ headerId: hId, limit: 15 });
          if (hRes.data?.success) {
            const hRaw = hRes.data.results || hRes.data.result?.items || hRes.data.result || [];
            const hItems = (Array.isArray(hRaw) ? hRaw : []).filter((p) => String(p._id || p.id) !== productId);
            if (hItems.length > items.length) items = hItems;
          }
        }
        const finalItems = items.slice(0, 10);
        similarProductsMemoryCache.set(simKey, finalItems);
        if (alive) setSimilarProducts(finalItems);
      } catch {
        // similar products are optional
      }
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps

  // EMI / finance card only for header categories the admin switched on
  useEffect(() => {
    let alive = true;
    loadEmiHeaders().then((h) => alive && setEmiHeaders(h));
    return () => {
      alive = false;
    };
  }, []);
  const showFinanceButton = isFinanceHeader(emiHeaders, activeProduct);

  const isRefurbishedProduct = useMemo(() => {
    const p = selectedProduct;
    if (!p) return false;
    if (p.conditionType === "new" && p.catalogType !== "refurbished") return false;
    return p.conditionType === "refurbished" || p.isRefurbished || p.catalogType === "refurbished";
  }, [selectedProduct]);

  const allImages = useMemo(() => {
    const prod = activeProduct;
    if (!prod) return [];
    const images = [];
    if (prod.mainImage) images.push(prod.mainImage);
    else if (prod.image) images.push(prod.image);
    if (Array.isArray(prod.galleryImages)) images.push(...prod.galleryImages);
    else if (Array.isArray(prod.images)) images.push(...prod.images.filter((img) => img !== prod.mainImage && img !== prod.image));
    if (Array.isArray(prod.variants)) {
      prod.variants.forEach((v) => {
        if (Array.isArray(v.images)) images.push(...v.images);
        else if (v.image) images.push(v.image);
      });
    }
    const valid = images.filter((img) => img && typeof img === "string" && img.trim().length > 0 && !img.includes("api-preprod.phonepe.com"));
    return [...new Set(valid)];
  }, [activeProduct]);

  const goToImage = useCallback((i) => {
    setActiveImageIndex(i);
    activeImageIndexRef.current = i;
    carouselRef.current?.scrollToIndex?.({ index: i, animated: true });
  }, []);

  const handleVariantSelect = (v) => {
    setSelectedVariant(v);
    const variantImage = v.images && v.images.length > 0 ? v.images[0] : v.image;
    if (variantImage) {
      const i = allImages.findIndex((img) => img === variantImage);
      if (i !== -1) goToImage(i);
    }
  };

  const activeVariants = useMemo(() => (Array.isArray(activeProduct?.variants) && activeProduct.variants.length > 0 ? activeProduct.variants : []), [activeProduct]);
  const isMatrix = isMatrixProduct(activeProduct);
  const phoneLayout = isMatrix && phoneAxes(activeProduct).isPhone;
  const variantKey = String(selectedVariant?.sku || selectedVariant?.name || "").trim();
  const currentStock = useMemo(() => (activeProduct ? resolveVariantStock(activeProduct, variantKey) : 0), [activeProduct, variantKey]);

  const isSoldOut = useMemo(() => {
    const prod = activeProduct;
    if (!prod) return false;
    if (activeVariants.length > 0) {
      const anyInStock = activeVariants.some((v) => (typeof v?.stock === "number" ? v.stock : Number(v?.stock || 0)) > 0);
      if (!anyInStock) return true;
      if (selectedVariant) {
        const matched = activeVariants.find((v) => sameVariant(v, selectedVariant));
        const stockVal = matched ? (typeof matched.stock === "number" ? matched.stock : Number(matched.stock || 0)) : typeof selectedVariant.stock === "number" ? selectedVariant.stock : Number(selectedVariant.stock || 0);
        if (stockVal <= 0) return true;
      } else if (currentStock <= 0) {
        return true;
      }
      return false;
    }
    const rootStock = typeof prod.stock === "number" ? prod.stock : Number(prod.stock ?? 0);
    return currentStock <= 0 || rootStock <= 0;
  }, [activeProduct, activeVariants, selectedVariant, currentStock]);
  const isLowStock = currentStock > 0 && currentStock <= 2 && !isSoldOut;

  const resolvedSellingPrice = useMemo(() => {
    const prod = activeProduct;
    if (!prod) return 0;
    if (selectedVariant) return Number(selectedVariant.salePrice || selectedVariant.price || 0);
    if (prod.salePrice && Number(prod.salePrice) > 0) return Number(prod.salePrice);
    return Number(prod.price || 0);
  }, [selectedVariant, activeProduct]);

  const resolvedOriginalPrice = useMemo(() => {
    const prod = activeProduct;
    if (!prod) return 0;
    if (selectedVariant) {
      return Number(
        selectedVariant.price && selectedVariant.salePrice && Number(selectedVariant.price) > Number(selectedVariant.salePrice)
          ? selectedVariant.price
          : selectedVariant.originalPrice || selectedVariant.mrp || resolvedSellingPrice,
      );
    }
    if (prod.originalPrice && Number(prod.originalPrice) > 0) return Number(prod.originalPrice);
    if (prod.mrp && Number(prod.mrp) > 0) return Number(prod.mrp);
    if (prod.salePrice && Number(prod.salePrice) > 0 && Number(prod.price) > Number(prod.salePrice)) return Number(prod.price);
    return resolvedSellingPrice;
  }, [selectedVariant, activeProduct, resolvedSellingPrice]);

  const effectivePrice = resolvedSellingPrice;
  const hasDiscount = effectivePrice > 0 && resolvedOriginalPrice > effectivePrice;
  const discountPercent = hasDiscount ? Math.round(((resolvedOriginalPrice - effectivePrice) / resolvedOriginalPrice) * 100) : 0;
  const inr = (n) => formatPrice(n).replace("₹", "");

  const activeVariantKey = variantKey;
  const cartItem = useMemo(() => {
    if (!productId) return null;
    return cart.find((item) => {
      const itemPid = String(item.id || item._id || "");
      const itemSku = String(item.variantSku || "").trim();
      if (itemPid !== productId) return false;
      if (activeVariantKey) return itemSku === activeVariantKey;
      return !itemSku || itemSku === activeVariantKey;
    });
  }, [cart, productId, activeVariantKey]);
  const quantity = cartItem ? Number(cartItem.quantity || 0) : 0;
  const maxAllowed = currentStock > 0 ? Math.min(currentStock, 10) : 0;

  const isWishlisted = useMemo(() => {
    const ids = [activeProduct?.id, activeProduct?._id, selectedProduct?.id, selectedProduct?._id].filter(Boolean);
    return ids.some((id) => isInWishlist(id));
  }, [activeProduct, selectedProduct, isInWishlist]);

  const goLogin = () => router.push({ pathname: "/login", params: { from: `/product/${idParam}` } });

  const handleShare = async () => {
    const prod = activeProduct;
    if (!prod) return;
    const idOrSlug = prod.slug || prod._id || prod.id;
    const shareUrl = `${SITE_URL}/product/${idOrSlug}`;
    const price = selectedVariant?.salePrice || selectedVariant?.price || prod.salePrice || prod.price;
    try {
      await Share.share({ title: prod.name || "Check out this product on Anushka Connect", message: `Check out ${prod.name} on Anushka Connect for just ₹${price}!\n${shareUrl}` });
    } catch {
      toast.error("Could not open share");
    }
  };

  const onToggleWishlist = () => {
    if (!isAuthenticated) return goLogin();
    const prod = activeProduct;
    toggleWishlist({ ...prod, id: prod?.id || prod?._id, _id: prod?._id || prod?.id, conditionType: isRefurbishedProduct ? "refurbished" : prod?.conditionType || "new" });
  };

  const handleAddToCart = async () => {
    if (busy || awaitingFull) return;
    if (!isAuthenticated) return goLogin();
    if (!canAddToCart) return toast.error(deliveryWarning || "This item is only delivered in local areas.");
    if (isSoldOut) return toast.error("This product is currently sold out.");
    setBusy(true);
    try {
      await addToCart({ ...activeProduct, conditionType: isRefurbishedProduct ? "refurbished" : activeProduct?.conditionType || "new" }, 1, variantKey, {});
      router.push("/cart");
    } finally {
      setBusy(false);
    }
  };

  const handleBuyNow = () => {
    if (awaitingFull) return;
    if (!isAuthenticated) return goLogin();
    if (!canAddToCart) return toast.error(deliveryWarning || "This item is only delivered in local areas.");
    if (isSoldOut) return toast.error("This product is currently sold out.");
    const t = activeProduct;
    const isLocal = fulfillmentType === "LOCAL_RIDERS" || fulfillmentType === "LOCAL";
    const buyNowItem = {
      id: t?.id || t?._id,
      _id: t?.id || t?._id,
      name: t.name,
      title: t.name,
      image: lineImageFor(t, selectedVariant),
      price: resolvedSellingPrice,
      salePrice: resolvedSellingPrice,
      originalPrice: resolvedOriginalPrice > resolvedSellingPrice ? resolvedOriginalPrice : t.originalPrice || t.mrp || resolvedSellingPrice,
      variantSku: variantKey,
      variantName: selectedVariant?.name || "",
      variant: selectedVariant || null,
      quantity: 1,
      fulfillmentType: isLocal ? "LOCAL" : "SHIPROCKET",
      conditionType: isRefurbishedProduct ? "refurbished" : t?.conditionType || "new",
      weight: t.weight,
      dimensions: t.dimensions,
      slug: t.slug || "",
      productData: t,
    };
    setDirectBuy(buyNowItem, {
      returnProductUrl: `/product/${t.slug || t.id || t._id}`,
      initialFulfillmentType: isLocal ? "LOCAL" : fulfillmentType === "SHIPROCKET" ? "SHIPROCKET" : null,
      destinationPincode: customerPincode || "",
    });
    router.push({ pathname: "/checkout", params: { fromBuyNow: "1" } });
  };

  const handleIncrement = () => {
    if (!isAuthenticated) return goLogin();
    if (quantity >= currentStock) return toast.error(`You cannot add more than available stock (${currentStock} units)`);
    if (quantity >= maxAllowed) return toast.error(`Maximum allowed order quantity is ${maxAllowed} units per item`);
    updateQuantity(productId, 1, variantKey);
  };
  const handleDecrement = () => {
    if (quantity === 1) removeFromCart(productId, variantKey);
    else updateQuantity(productId, -1, variantKey);
  };

  // Android back closes the review photo first (the zoom view closes through its own Modal)
  useEffect(() => {
    if (!previewReviewImage) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setPreviewReviewImage(null);
      return true;
    });
    return () => sub.remove();
  }, [previewReviewImage]);

  const cleanDesc = cleanDescription(activeProduct?.description);

  const specificationsList = useMemo(() => {
    if (!activeProduct) return [];
    const list = [];
    const seen = new Set();
    if (Array.isArray(activeProduct.dynamicAttributes)) {
      activeProduct.dynamicAttributes.forEach((attr) => {
        if (attr && (attr.name || attr.value)) {
          const k = String(attr.name || "").trim();
          const v = String(attr.value || "").trim();
          if (k && v && !seen.has(k.toLowerCase())) {
            seen.add(k.toLowerCase());
            list.push({ label: k, value: v });
          }
        }
      });
    }
    if (Array.isArray(activeProduct.specifications)) {
      activeProduct.specifications.forEach((s) => {
        if (s && (s.key || s.value)) {
          const k = String(s.key || "").trim();
          const v = String(s.value || "").trim();
          if (k && v && !seen.has(k.toLowerCase())) {
            seen.add(k.toLowerCase());
            list.push({ label: k, value: v });
          }
        }
      });
    }
    const standard = [
      { key: "Brand", value: activeProduct.brand },
      { key: "Type", value: activeProduct.type },
      { key: "Model Name", value: activeProduct.modelName || (activeProduct.name !== selectedProduct?.name ? activeProduct.name : "") },
      { key: "Quantity", value: selectedVariant?.name || activeProduct.quantity },
      { key: "Pack Of", value: activeProduct.packOf },
      { key: "Container Type", value: activeProduct.containerType },
      { key: "Maximum Shelf Life", value: activeProduct.shelfLife },
      { key: "FSSAI Number", value: activeProduct.fssaiLicense },
      { key: "Country of Origin", value: activeProduct.countryOfOrigin },
      { key: "Weight", value: activeProduct.weight },
    ];
    standard.forEach((f) => {
      if (f.value && !seen.has(f.key.toLowerCase())) {
        seen.add(f.key.toLowerCase());
        list.push({ label: f.key, value: String(f.value).trim() });
      }
    });
    return list;
  }, [activeProduct, selectedProduct, selectedVariant]);

  // The real return rule is in the Delivery details box, so a fixed "7-Day Return / Replacement" badge must not contradict it.
  const resolvedTrustBadges = useMemo(
    () => resolveTrustBadges(activeProduct).filter((b) => !/return|replace/i.test(String(b?.title || "")) && String(b?.icon || "") !== "return"),
    [activeProduct],
  );

  const approvedReviews = useMemo(() => (reviews || []).filter((r) => r.status === "approved" || r.status === undefined), [reviews]);
  const reviewCount = approvedReviews.length;
  const avgRating = reviewCount > 0 ? (approvedReviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / reviewCount).toFixed(1) : null;

  const cartBadge = (isRefurbishedProduct ? refurbishedCartCount : groceryCartCount) || cartCount || 0;

  // ---------- no product yet ----------
  if (!activeProduct) {
    return (
      <View style={[styles.root, { backgroundColor: HEADER_COLOR }]}>
        <StatusBar style="light" />
        <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={() => router.back()} style={styles.headerBack} accessibilityLabel="Back">
            <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.5} />
          </Pressable>
        </View>
        <View style={styles.centerBox}>
          {loadFailed ? (
            <>
              <Text style={styles.notFoundTitle}>Product not found</Text>
              <Text style={styles.notFoundText}>This product is not available right now.</Text>
              <Pressable onPress={() => router.replace("/")} style={styles.notFoundBtn}>
                <Text style={styles.notFoundBtnText}>Go to Home</Text>
              </Pressable>
            </>
          ) : (
            <ActivityIndicator color="#2563EB" size="large" />
          )}
        </View>
      </View>
    );
  }

  const imageHeight = 360;
  const descriptionOpen = isDescriptionOpen ?? specificationsList.length === 0;
  const rawName = activeProduct.name || selectedProduct?.name || "";
  const storeSel = activeProduct.sellerId || selectedProduct?.sellerId;
  const storeTarget = (() => {
    if (!storeSel) return null;
    if (typeof storeSel === "object") {
      if (storeSel.slug) return storeSel.slug;
      if (storeSel.shopName) {
        const slug = String(storeSel.shopName).toLowerCase().trim().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        if (slug) return slug;
      }
      if (storeSel._id) return String(storeSel._id);
    }
    if (typeof storeSel === "string" && storeSel.trim()) return storeSel.trim();
    return null;
  })();
  const openStore = () => {
    if (storeTarget) router.push({ pathname: "/store/[id]", params: { id: String(storeTarget) } });
    else router.push("/products");
  };
  const openStoreForPhone = () => {
    const slug = activeProduct.brandStore?.slug;
    if (slug) router.push({ pathname: "/brand/[slug]", params: { slug: String(slug) } });
    else openStore();
  };

  return (
    <View style={[styles.root, { backgroundColor: HEADER_COLOR }]}>
      <StatusBar style="light" />
      {/* Top header bar: back, white search field, cart with badge */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={() => router.back()} style={styles.headerBack} accessibilityLabel="Back">
          <ArrowLeft size={22} color="#FFFFFF" strokeWidth={2.5} />
        </Pressable>
        <Pressable onPress={() => router.push("/search")} style={styles.searchPill}>
          <Search size={17} color="#94A3B8" />
          <Text numberOfLines={1} style={styles.searchText}>
            Search for products
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push("/cart")} style={styles.headerCart} accessibilityLabel="Cart">
          <ShoppingCart size={22} color="#FFFFFF" strokeWidth={2.2} />
          {cartBadge > 0 && (
            <View style={[styles.cartBadge, { borderColor: HEADER_COLOR }]}>
              <Text style={styles.cartBadgeText}>{cartBadge > 99 ? "99+" : cartBadge}</Text>
            </View>
          )}
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 104 + insets.bottom }} showsVerticalScrollIndicator={false}>
        {/* Image carousel */}
        <LinearGradient colors={isRefurbishedProduct ? ["#EFF6FF", "#F0F9FF", "#FFFFFF"] : ["#FFF2E8", "#FFF7F2", "#FFFFFF"]} style={[styles.carousel, { height: imageHeight, borderBottomColor: isRefurbishedProduct ? "#DBEAFE" : "#FFEDD5" }]}>
          <FlatList
            ref={carouselRef}
            data={allImages}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item, i) => `${i}-${item}`}
            getItemLayout={(_, i) => ({ length: screenW, offset: screenW * i, index: i })}
            onScroll={(e) => {
              const index = Math.round(e.nativeEvent.contentOffset.x / screenW);
              if (index !== activeImageIndexRef.current) {
                activeImageIndexRef.current = index;
                setActiveImageIndex(index);
              }
            }}
            scrollEventThrottle={32}
            initialNumToRender={1}
            windowSize={3}
            renderItem={({ item }) => (
              <Pressable onPress={() => setLightboxOpen(true)} style={{ width: screenW, height: imageHeight - 36, marginTop: 12, alignItems: "center", justifyContent: "center" }}>
                <Image source={{ uri: applyCloudinaryTransform(item, IMAGE_PRESETS.PRODUCT_DETAIL) }} placeholder={{ uri: applyCloudinaryTransform(item, IMAGE_PRESETS.PRODUCT_THUMB) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={150} />
              </Pressable>
            )}
          />
          {allImages.length > 1 && (
            <View style={styles.dots} pointerEvents="none">
              {allImages.map((_, i) => (
                <View key={i} style={[styles.dot, i === activeImageIndex ? { width: 24, backgroundColor: isRefurbishedProduct ? "#2563EB" : "#2875E8" } : { width: 6, backgroundColor: isRefurbishedProduct ? "#BFDBFE" : "#FED7AA" }]} />
              ))}
            </View>
          )}
          <View style={styles.floatStack}>
            <Pressable onPress={onToggleWishlist} style={[styles.floatBtn, isWishlisted ? { backgroundColor: "#FFF1F2", borderColor: "#FECDD3" } : null]} accessibilityLabel="Wishlist">
              <Heart size={18} color={isWishlisted ? "#F43F5E" : "#334155"} fill={isWishlisted ? "#F43F5E" : "none"} strokeWidth={2.2} />
            </Pressable>
            <Pressable onPress={handleShare} style={styles.floatBtn} accessibilityLabel="Share">
              <Share2 size={17} color="#334155" strokeWidth={2.2} />
            </Pressable>
          </View>
        </LinearGradient>

        {/* Thumbnail row (phones show colour photo cards instead) */}
        {allImages.length > 1 && !phoneLayout && !awaitingFull && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbRow}>
            {allImages.map((img, i) => (
              <Pressable key={i} onPress={() => goToImage(i)} style={[styles.thumb, i === activeImageIndex ? { borderWidth: 3, borderColor: "#374151" } : { borderWidth: 2, borderColor: "#4B5563" }]}>
                <Image source={{ uri: applyCloudinaryTransform(img, IMAGE_PRESETS.ICON) }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
              </Pressable>
            ))}
          </ScrollView>
        )}

        {awaitingFull ? (
          <View style={{ paddingVertical: 48, paddingHorizontal: 24, alignItems: "center", gap: 12 }}>
            {fullFailed ? (
              <>
                <Text style={styles.notFoundText}>Could not load the product details. Check your internet and try again.</Text>
                <Pressable
                  onPress={() => {
                    setFullFailed(false);
                    setReloadKey((k) => k + 1);
                  }}
                  style={styles.notFoundBtn}
                >
                  <Text style={styles.notFoundBtnText}>Try again</Text>
                </Pressable>
              </>
            ) : (
              <ActivityIndicator color="#2875E8" size="large" />
            )}
          </View>
        ) : (
        <View style={styles.info}>
          {phoneLayout && <PhoneVariantPicker product={activeProduct} selectedVariant={selectedVariant} onSelect={handleVariantSelect} />}

          {/* Title */}
          <View>
            {phoneLayout ? (
              <View style={styles.phoneBrandRow}>
                {!!(selectedProduct?.brand || selectedProduct?.brandStore?.name) && <Text style={styles.phoneBrand}>{selectedProduct.brand || selectedProduct.brandStore?.name}</Text>}
                <Pressable onPress={openStoreForPhone} hitSlop={6}>
                  <Text style={styles.visitStoreSmall}>Visit store</Text>
                </Pressable>
              </View>
            ) : (
              <BrandStoreLink product={selectedProduct || activeProduct} />
            )}
            <Text style={phoneLayout ? styles.titlePhone : styles.title}>
              {rawName}
              {phoneLayout && selectedVariant ? ` ${phoneTitleSuffix(activeProduct, selectedVariant)}` : ""}
            </Text>
            <RefurbishedInfo product={selectedProduct || activeProduct} />
          </View>

          {!phoneLayout && (
            <Pressable onPress={openStore} style={styles.visitStore} hitSlop={6}>
              <Text style={styles.visitStoreText}>Visit store</Text>
              <ChevronRight size={13} color="#2874F0" />
            </Pressable>
          )}

          {/* Price row */}
          {phoneLayout ? (
            <View style={styles.priceRow}>
              {hasDiscount && <Text style={styles.phoneOff}>{`↓${discountPercent}%`}</Text>}
              {hasDiscount && <Text style={styles.phoneMrp}>{inr(resolvedOriginalPrice)}</Text>}
              <Text style={styles.phonePrice}>{`₹${inr(effectivePrice)}`}</Text>
            </View>
          ) : (
            <View style={styles.priceRow}>
              <Text style={styles.price}>{`₹${inr(effectivePrice)}`}</Text>
              {hasDiscount && (
                <>
                  <Text style={styles.mrp}>{`₹${inr(resolvedOriginalPrice)}`}</Text>
                  <View style={[styles.offPill, { backgroundColor: "#EFF6FF", borderColor: isRefurbishedProduct ? "#BFDBFE" : "#FED7AA" }]}>
                    <Text style={[styles.offPillText, { color: isRefurbishedProduct ? "#2563EB" : "#2875E8" }]}>{`${discountPercent}% OFF`}</Text>
                  </View>
                </>
              )}
            </View>
          )}
          {isLowStock && (
            <View style={styles.lowStock}>
              <Zap size={13} color="#D97706" fill="#F59E0B" />
              <Text style={styles.lowStockText}>{`Hurry, only ${currentStock} left in stock!`}</Text>
            </View>
          )}
          {isSoldOut && (
            <View style={styles.soldOut}>
              <AlertTriangle size={13} color="#E11D48" />
              <Text style={styles.soldOutText}>Sold Out</Text>
            </View>
          )}

          {isMatrix && !phoneLayout && <VariantOptionPicker compact product={activeProduct} selectedVariant={selectedVariant} onSelect={handleVariantSelect} />}

          {!isMatrix && activeVariants.filter((v) => v.name).length > 0 && (
            <View style={{ paddingTop: 4, marginBottom: 4 }}>
              <Text style={styles.selectVariantTitle}>SELECT VARIANT</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
                {activeVariants
                  .filter((v) => v.name)
                  .map((v, idx) => {
                    const on = selectedVariant?.sku === v.sku;
                    const accent = isRefurbishedProduct ? "#2563EB" : "#6666FF";
                    return (
                      <Pressable key={idx} onPress={() => handleVariantSelect(v)} style={[styles.variantChip, on ? { backgroundColor: isRefurbishedProduct ? "#EFF6FF" : "#ECFEFF", borderColor: accent } : { backgroundColor: "#F8FAFC", borderColor: "#F1F5F9" }]}>
                        <Text style={[styles.variantChipText, { color: on ? (isRefurbishedProduct ? "#1D4ED8" : "#6666FF") : "#64748B" }]}>
                          {v.name}
                          {typeof v.stock === "number" && v.stock <= 0 ? <Text style={{ color: "#EF4444", fontSize: 10 }}> (Sold Out)</Text> : null}
                        </Text>
                        {on && <View style={[styles.variantCorner, { backgroundColor: accent }]} />}
                      </Pressable>
                    );
                  })}
              </ScrollView>
            </View>
          )}

          <View style={styles.divider} />

          <DeliveryDetailsCard
            product={activeProduct}
            settings={settings}
            isShiprocket={fulfillmentType === "SHIPROCKET"}
            shopName={typeof storeSel === "object" ? String(storeSel?.shopName || "").trim() : ""}
            onOpenStore={openStore}
          />

          {showFinanceButton && (
            <Pressable onPress={() => setShowFinance(true)} style={styles.financeCard}>
              <View style={styles.financeIcon}>
                <Calculator size={20} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.financeTitle}>Buy on EMI</Text>
                <Text style={styles.financeSub}>Check your monthly EMI and send a quotation</Text>
              </View>
              <ChevronRight size={18} color="#2563EB" />
            </Pressable>
          )}

          {/* Trust badges */}
          {resolvedTrustBadges.length > 0 && (
            <View style={styles.badgeRow}>
              {resolvedTrustBadges.map((badge, idx) => {
                const Icon = trustIcon(badge.icon);
                const title = String(badge.title || "");
                const chevron = title.toLowerCase().includes("detail") || title.toLowerCase().includes("return");
                return (
                  <View key={idx} style={[styles.badge, resolvedTrustBadges.length === 1 ? { maxWidth: 200 } : null]}>
                    <View style={styles.badgeIcon}>
                      <Icon size={18} color="#1E293B" strokeWidth={2.3} />
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                      <Text style={styles.badgeText}>{title}</Text>
                      {chevron && <ChevronRight size={12} color="#94A3B8" />}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* More Details */}
          {specificationsList.length > 0 && (
            <CollapseCard title={<Text style={styles.cardTitle}>More Details</Text>} open={isMoreDetailsOpen} onToggle={() => setIsMoreDetailsOpen(!isMoreDetailsOpen)}>
              <View style={styles.specList}>
                {specificationsList.map((item, idx) => {
                  const SpecIcon = iconForSpec(item.label);
                  return (
                    <View key={idx} style={styles.specRow}>
                      <View style={styles.specIcon}>
                        <SpecIcon size={18} color="#0369A1" strokeWidth={1.8} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.specLabel}>{item.label}</Text>
                        <Text style={styles.specValue}>{item.value}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </CollapseCard>
          )}

          {/* Description */}
          {!!cleanDesc && (
            <CollapseCard title={<Text style={styles.cardTitle}>Product Description</Text>} open={descriptionOpen} onToggle={() => setIsDescriptionOpen(!descriptionOpen)}>
              <View style={{ padding: 16, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#F1F5F9" }}>
                <Text style={styles.descText}>{cleanDesc}</Text>
              </View>
            </CollapseCard>
          )}

          {/* Ratings and reviews */}
          <CollapseCard
            title={
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={styles.cardTitle}>Ratings and reviews</Text>
                  {reviewCount > 0 && (
                    <View style={styles.avgPill}>
                      <Star size={12} color="#059669" fill="#059669" />
                      <Text style={styles.avgPillText}>{avgRating}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.reviewSub}>{reviewCount === 0 ? "No reviews yet. Be the first to review!" : `${avgRating} ★ based on ${reviewCount} ${reviewCount === 1 ? "review" : "reviews"}`}</Text>
              </View>
            }
            open={isReviewsOpen}
            onToggle={() => setIsReviewsOpen(!isReviewsOpen)}
          >
            <View style={{ paddingHorizontal: 16, paddingBottom: 4, borderTopWidth: 1, borderTopColor: "#F1F5F9" }}>
              {reviewLoading ? (
                <View style={styles.reviewLoading}>
                  <ActivityIndicator size="small" color="#6666FF" />
                  <Text style={styles.reviewLoadingText}>Loading reviews...</Text>
                </View>
              ) : reviewCount === 0 ? (
                <View style={{ paddingVertical: 24, alignItems: "center" }}>
                  <Text style={styles.noReviews}>No reviews yet. Be the first to review!</Text>
                </View>
              ) : (
                approvedReviews.map((r, idx) => (
                  <View key={r._id || idx} style={[styles.review, idx > 0 && { borderTopWidth: 1, borderTopColor: "#F1F5F9" }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>{(r.userId?.name || "Customer")[0].toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.reviewer}>{r.userId?.name || "Verified Customer"}</Text>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
                            <View style={{ flexDirection: "row", gap: 2 }}>
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star key={star} size={12} color={star <= (Number(r.rating) || 5) ? "#059669" : "#E2E8F0"} fill={star <= (Number(r.rating) || 5) ? "#059669" : "#E2E8F0"} />
                              ))}
                            </View>
                            <View style={styles.verified}>
                              <Text style={styles.verifiedText}>Verified Buyer</Text>
                            </View>
                          </View>
                        </View>
                      </View>
                      <Text style={styles.reviewDate}>{reviewDate(r.createdAt)}</Text>
                    </View>
                    <Text style={styles.reviewComment}>{r.comment}</Text>
                    {Array.isArray(r.images) && r.images.length > 0 && (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingLeft: 40, paddingTop: 4 }}>
                        {r.images.map((imgUrl, imgIdx) => (
                          <Pressable key={imgIdx} onPress={() => setPreviewReviewImage(imgUrl)}>
                            <Image source={{ uri: applyCloudinaryTransform(imgUrl) }} style={styles.reviewImg} contentFit="cover" />
                          </Pressable>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                ))
              )}
            </View>
          </CollapseCard>

          {/* Similar products */}
          {similarProducts.length > 0 && (
            <View style={{ marginVertical: 20 }}>
              <View style={styles.similarHead}>
                <Text style={styles.similarTitle}>Similar Products</Text>
                <Text style={styles.similarHint}>Swipe right →</Text>
              </View>
              <FlatList horizontal data={similarProducts} keyExtractor={(p) => String(p._id || p.id)} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 12, paddingTop: 4 }} renderItem={({ item }) => <ProductCard product={item} style={{ width: 150 }} />} />
            </View>
          )}
        </View>
        )}
      </ScrollView>

      {/* Sticky bottom bar */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(20, 12 + insets.bottom) }]}>
        <View style={styles.bottomInner}>
          {!canAddToCart ? (
            <View style={[styles.stateBtn, { backgroundColor: "#F1F5F9", borderColor: "#E2E8F0" }]}>
              <Ban size={16} color="#F87171" strokeWidth={2.5} />
              <Text numberOfLines={1} style={[styles.stateBtnText, { color: "#64748B" }]}>
                Quick Delivery Not Available
              </Text>
            </View>
          ) : isSoldOut ? (
            <View style={[styles.stateBtn, { backgroundColor: "#E2E8F0", borderColor: "#CBD5E1" }]}>
              <Ban size={16} color="#475569" strokeWidth={2.5} />
              <Text numberOfLines={1} style={[styles.stateBtnText, { color: "#475569" }]}>
                Sold Out
              </Text>
            </View>
          ) : (
            <>
              {quantity > 0 ? (
                <View style={styles.qtyPill}>
                  <Pressable onPress={handleDecrement} style={styles.qtyBtn} accessibilityLabel="Decrease">
                    <Minus size={16} color="#0F172A" strokeWidth={2.5} />
                  </Pressable>
                  <Text style={styles.qtyText}>{`${quantity} in cart`}</Text>
                  <Pressable onPress={handleIncrement} disabled={quantity >= maxAllowed} style={[styles.qtyBtn, quantity >= maxAllowed && { opacity: 0.3 }]} accessibilityLabel="Increase">
                    <Plus size={16} color="#0F172A" strokeWidth={2.5} />
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={handleAddToCart} disabled={busy} style={styles.addBtn}>
                  <Text style={styles.addBtnText}>Add to cart</Text>
                </Pressable>
              )}
              <Pressable onPress={handleBuyNow} style={styles.buyBtn}>
                <Text style={styles.buyTop}>Buy now</Text>
                {effectivePrice > 0 && <Text style={styles.buySub}>{`at ₹${inr(effectivePrice)}`}</Text>}
              </Pressable>
            </>
          )}
        </View>
      </View>

      <ImageLightbox visible={lightboxOpen} images={allImages.map((img) => applyCloudinaryTransform(img, IMAGE_PRESETS.PRODUCT_FULL))} initialIndex={activeImageIndex} onClose={() => setLightboxOpen(false)} />

      {showFinance && showFinanceButton && <FinanceCalculatorModal productId={productId} variantKey={activeVariantKey} onClose={() => setShowFinance(false)} />}

      <Modal visible={!!previewReviewImage} transparent animationType="fade" onRequestClose={() => setPreviewReviewImage(null)}>
        <Pressable style={styles.previewBack} onPress={() => setPreviewReviewImage(null)}>
          <View style={styles.previewBox}>
            <Pressable onPress={() => setPreviewReviewImage(null)} style={styles.previewClose} accessibilityLabel="Close">
              <X size={18} color="#FFFFFF" />
            </Pressable>
            {!!previewReviewImage && <Image source={{ uri: previewReviewImage }} style={{ width: "100%", height: 360 }} contentFit="contain" />}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerBar: { paddingHorizontal: 14, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: HEADER_COLOR },
  headerBack: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  searchPill: { flex: 1, height: 40, borderRadius: 20, backgroundColor: "#FFFFFF", paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 },
  searchText: { flex: 1, fontSize: 12, fontFamily: fonts.regular, color: "#94A3B8" },
  headerCart: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  cartBadge: { position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 4, borderRadius: 10, borderWidth: 2, backgroundColor: "#FF5200", alignItems: "center", justifyContent: "center" },
  cartBadgeText: { color: "#FFFFFF", fontSize: 10, fontFamily: fonts.black },
  scroll: { flex: 1, backgroundColor: "#FFFFFF" },
  centerBox: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", padding: 24 },
  notFoundTitle: { fontSize: 18, fontFamily: fonts.bold, color: "#0F172A" },
  notFoundText: { marginTop: 6, fontSize: 13, fontFamily: fonts.regular, color: "#64748B", textAlign: "center" },
  notFoundBtn: { marginTop: 16, backgroundColor: "#2563EB", borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 },
  notFoundBtnText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.bold },
  carousel: { width: "100%", borderBottomWidth: 1 },
  dots: { position: "absolute", bottom: 8, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  floatStack: { position: "absolute", top: 12, right: 12, gap: 10 },
  floatBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.95)", borderWidth: 1, borderColor: "#E2E8F0", alignItems: "center", justifyContent: "center" },
  thumbRow: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4, gap: 12 },
  thumb: { width: 65, height: 65, borderRadius: 16, backgroundColor: "#FFFFFF", overflow: "hidden", padding: 6 },
  info: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, rowGap: 12 },
  phoneBrandRow: { marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 12 },
  phoneBrand: { fontSize: 13, fontFamily: fonts.extrabold, color: "#0F172A" },
  visitStoreSmall: { fontSize: 12, fontFamily: fonts.semibold, color: "#2874F0" },
  title: { fontSize: 20, fontFamily: fonts.extrabold, color: "#0F172A", lineHeight: 27, letterSpacing: -0.3 },
  titlePhone: { fontSize: 14, fontFamily: fonts.regular, color: "#0F172A", lineHeight: 20 },
  visitStore: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-start" },
  visitStoreText: { fontSize: 12, fontFamily: fonts.semibold, color: "#2874F0" },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingTop: 2 },
  price: { fontSize: 24, fontFamily: fonts.black, color: "#0F172A", letterSpacing: -0.4 },
  mrp: { fontSize: 14, fontFamily: fonts.bold, color: "#94A3B8", textDecorationLine: "line-through" },
  offPill: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2, alignSelf: "center" },
  offPillText: { fontSize: 12, fontFamily: fonts.black, letterSpacing: 0.4 },
  phoneOff: { fontSize: 16, fontFamily: fonts.extrabold, color: "#15803D" },
  phoneMrp: { fontSize: 14, fontFamily: fonts.semibold, color: "#94A3B8", textDecorationLine: "line-through" },
  phonePrice: { fontSize: 18, fontFamily: fonts.black, color: "#0F172A", letterSpacing: -0.3 },
  lowStock: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "rgba(253,230,138,0.8)", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  lowStockText: { fontSize: 12, fontFamily: fonts.bold, color: "#B45309" },
  soldOut: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "rgba(254,205,211,0.8)", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  soldOutText: { fontSize: 12, fontFamily: fonts.bold, color: "#BE123C" },
  selectVariantTitle: { fontSize: 10, fontFamily: fonts.black, color: "#94A3B8", letterSpacing: 1.5, marginBottom: 6 },
  variantChip: { borderRadius: 12, borderWidth: 2, paddingHorizontal: 16, paddingVertical: 8, overflow: "hidden" },
  variantChipText: { fontSize: 12, fontFamily: fonts.bold },
  variantCorner: { position: "absolute", top: 0, right: 0, width: 10, height: 10, borderBottomLeftRadius: 8 },
  divider: { height: 1, backgroundColor: "#F1F5F9" },
  financeCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1, borderColor: "rgba(191,219,254,0.7)", backgroundColor: "rgba(239,246,255,0.6)", paddingHorizontal: 16, paddingVertical: 14 },
  financeIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#2563EB", alignItems: "center", justifyContent: "center" },
  financeTitle: { fontSize: 14, fontFamily: fonts.extrabold, color: "#0F172A" },
  financeSub: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B", marginTop: 2 },
  badgeRow: { flexDirection: "row", gap: 10, marginVertical: 2 },
  badge: { flex: 1, alignItems: "center", justifyContent: "center", padding: 12, backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
  badgeIcon: { width: 44, height: 44, borderRadius: 16, backgroundColor: "#F1F5F9", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  badgeText: { fontSize: 11, fontFamily: fonts.bold, color: "#0F172A", textAlign: "center", lineHeight: 14 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.9)", backgroundColor: "#FFFFFF", overflow: "hidden" },
  cardHead: { flexDirection: "row", alignItems: "center", padding: 16 },
  cardTitle: { fontSize: 16, fontFamily: fonts.bold, color: "#0F172A" },
  specList: { padding: 16, paddingTop: 12, rowGap: 12, borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  specRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  specIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#F0F9FF", alignItems: "center", justifyContent: "center" },
  specLabel: { fontSize: 11, fontFamily: fonts.regular, color: "#64748B" },
  specValue: { fontSize: 13, fontFamily: fonts.semibold, color: "#0F172A" },
  descText: { fontSize: 13, fontFamily: fonts.regular, color: "#475569", lineHeight: 21, paddingTop: 8 },
  avgPill: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#ECFDF5", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  avgPillText: { fontSize: 12, fontFamily: fonts.black, color: "#047857" },
  reviewSub: { marginTop: 2, fontSize: 12, fontFamily: fonts.medium, color: "#64748B" },
  reviewLoading: { paddingVertical: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  reviewLoadingText: { fontSize: 12, fontFamily: fonts.regular, color: "#94A3B8" },
  noReviews: { fontSize: 14, fontFamily: fonts.medium, color: "#94A3B8", fontStyle: "italic" },
  review: { paddingVertical: 14, rowGap: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#F1F5F9", borderWidth: 1, borderColor: "#E2E8F0", alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 12, fontFamily: fonts.bold, color: "#334155" },
  reviewer: { fontSize: 12, fontFamily: fonts.bold, color: "#0F172A" },
  verified: { backgroundColor: "#ECFDF5", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  verifiedText: { fontSize: 10, fontFamily: fonts.bold, color: "#047857" },
  reviewDate: { fontSize: 11, fontFamily: fonts.medium, color: "#94A3B8" },
  reviewComment: { paddingLeft: 40, fontSize: 13, fontFamily: fonts.regular, color: "#334155", lineHeight: 20 },
  reviewImg: { width: 64, height: 64, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0" },
  similarHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingHorizontal: 2 },
  similarTitle: { fontSize: 16, fontFamily: fonts.bold, color: "#0F172A", letterSpacing: -0.2 },
  similarHint: { fontSize: 11, fontFamily: fonts.semibold, color: "#94A3B8" },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.97)", borderTopWidth: 1, borderTopColor: "#F1F5F9", paddingHorizontal: 12, paddingTop: 12, elevation: 16, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: -10 } },
  bottomInner: { flexDirection: "row", alignItems: "center", gap: 12, maxWidth: 448, width: "100%", alignSelf: "center" },
  stateBtn: { flex: 1, height: 48, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12 },
  stateBtnText: { fontSize: 12, fontFamily: fonts.bold, textTransform: "uppercase", letterSpacing: 0.8 },
  qtyPill: { flex: 1, height: 48, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: "#FFC200", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 },
  qtyBtn: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  qtyText: { fontSize: 12, fontFamily: fonts.black, color: "#0F172A" },
  addBtn: { flex: 1, height: 48, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  addBtnText: { fontSize: 14, fontFamily: fonts.bold, color: "#1E293B" },
  buyBtn: { flex: 1, height: 48, borderRadius: 16, backgroundColor: "#FFC200", borderWidth: 1, borderColor: "#E6AC00", alignItems: "center", justifyContent: "center" },
  buyTop: { fontSize: 13, fontFamily: fonts.extrabold, color: "#0F172A", lineHeight: 16 },
  buySub: { fontSize: 11, fontFamily: fonts.bold, color: "#1E293B", lineHeight: 14 },
  previewBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", alignItems: "center", justifyContent: "center", padding: 16 },
  previewBox: { width: "100%", maxWidth: 480, backgroundColor: "#FFFFFF", borderRadius: 16, padding: 8, overflow: "hidden" },
  previewClose: { position: "absolute", top: 16, right: 16, zIndex: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
});

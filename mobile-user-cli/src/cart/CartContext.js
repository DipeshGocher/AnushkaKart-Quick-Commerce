import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { customerApi } from "../api/customerApi";
import { useAuth } from "../auth/AuthContext";
import { useLocation } from "../location/LocationContext";
import { toast } from "../utils/toast";
import { isRefurbishedItem, resolveVariantStock } from "../utils/productUtils";

// Port of frontend/src/modules/customer/context/CartContext.jsx.
// Signed-in customer: the server cart is the truth. Guest: the cart is kept on the phone (AsyncStorage "cart").
const CART_KEY = "cart";
const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);

const lineKey = (item) => `${item.id || item._id}::${String(item.variantSku || "").trim()}`;

const resolveVariantPricing = (product, variantSku = "") => {
  const normalizedKey = String(variantSku || "").trim();
  if (!normalizedKey) {
    return { price: Number(product?.price || 0), salePrice: Number(product?.salePrice || 0), variantName: "", variantImage: "" };
  }
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const hit = variants.find((v) => {
    const sku = String(v?.sku || "").trim();
    const name = String(v?.name || "").trim();
    return (sku && sku === normalizedKey) || (!sku && name === normalizedKey) || name === normalizedKey;
  });
  return {
    price: Number(hit?.price || product?.price || 0),
    salePrice: Number(hit?.salePrice || 0),
    variantName: String(hit?.name || "").trim(),
    variantImage: hit?.images && hit.images.length > 0 ? hit.images[0] : hit?.image || "",
  };
};

const normalizeBackendCart = (items) => {
  if (!items) return [];
  return items.map((item) => {
    const product = item.productId;
    const variantKey = String(item.variantSku || "").trim();
    const { price, salePrice, variantName, variantImage } = resolveVariantPricing(product, variantKey);
    const isRefurb = isRefurbishedItem(product);
    const availableStock = resolveVariantStock(product, variantKey);
    return {
      ...product,
      id: product?._id ? String(product._id) : "",
      conditionType: isRefurb ? "refurbished" : product?.conditionType || "new",
      quantity: item.quantity,
      variantSku: variantKey,
      variantName,
      stock: availableStock,
      availableStock,
      price,
      salePrice,
      image: variantImage || product?.mainImage,
      kitAddons: Array.isArray(item.kitAddons) ? item.kitAddons : [],
    };
  });
};

const calculateTotal = (items) =>
  items.reduce((total, item) => {
    const unit = Number(item.salePrice || 0) > 0 && Number(item.salePrice) < Number(item.price || 0) ? Number(item.salePrice) : Number(item.price || 0);
    let addonsTotal = 0;
    if (Array.isArray(item.kitAddons)) addonsTotal = item.kitAddons.reduce((sum, a) => sum + Number(a.price) * Number(a.quantity), 0);
    return total + (unit + addonsTotal) * Number(item.quantity || 0);
  }, 0);
const calculateCount = (items) => items.reduce((total, item) => total + (item.quantity || 0), 0);

export function CartProvider({ children }) {
  const { isAuthenticated, ready } = useAuth();
  const { currentLocation } = useLocation();
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(false);
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const pendingRef = useRef(0);
  const guestLoadedRef = useRef(false);

  const fetchCart = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const response = await customerApi.getCart();
      setCart(normalizeBackendCart(response.data.result.items));
    } catch {
      // keep the current cart; the next refresh tries again
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const syncCart = useCallback((backendItems) => {
    if (pendingRef.current === 0) setCart(normalizeBackendCart(backendItems));
  }, []);

  // login / logout: the server cart for a signed-in customer, the phone cart for a guest
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    if (isAuthenticated) {
      AsyncStorage.removeItem(CART_KEY).catch(() => {});
      guestLoadedRef.current = false;
      fetchCart();
    } else {
      AsyncStorage.getItem(CART_KEY)
        .then((raw) => {
          if (!alive) return;
          let parsed = [];
          try {
            parsed = raw ? JSON.parse(raw) : [];
          } catch {
            parsed = [];
          }
          setCart(Array.isArray(parsed) ? parsed.map((i) => ({ ...i, conditionType: isRefurbishedItem(i) ? "refurbished" : "new" })) : []);
        })
        .catch(() => alive && setCart([]))
        .finally(() => {
          guestLoadedRef.current = true;
        });
    }
    return () => {
      alive = false;
    };
  }, [isAuthenticated, ready, fetchCart]);

  // guest cart is saved on the phone (debounced)
  useEffect(() => {
    if (isAuthenticated || !guestLoadedRef.current) return;
    const t = setTimeout(() => AsyncStorage.setItem(CART_KEY, JSON.stringify(cart)).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [cart, isAuthenticated]);

  const removeFromCart = useCallback(
    async (productId, variantSku = "") => {
      const sku = String(variantSku || "").trim();
      const key = `${productId}::${sku}`;
      setCart((prev) => prev.filter((item) => lineKey(item) !== key));
      if (!isAuthenticated) return;
      pendingRef.current += 1;
      try {
        const response = await customerApi.removeFromCart(productId, sku);
        pendingRef.current -= 1;
        syncCart(response.data.result.items);
      } catch {
        pendingRef.current -= 1;
        if (pendingRef.current === 0) fetchCart();
      }
    },
    [isAuthenticated, syncCart, fetchCart],
  );

  const addToCart = useCallback(
    async (product, defaultQuantity = 1, forceVariantSku = null, options = {}) => {
      const id = product.id || product._id;
      const destinationPincode = String(currentLocation?.pincode || "").trim();

      if (!options?.skipDeliveryCheck) {
        if (!/^\d{6}$/.test(destinationPincode)) {
          toast.error("Select a delivery address with a valid pincode first.");
          return false;
        }
        let deliveryCheck;
        try {
          const response = await customerApi.validateCartDelivery({ customerPincode: destinationPincode, items: [{ productId: id }] });
          deliveryCheck = response.data?.result?.items?.[0];
        } catch (error) {
          toast.error(error?.response?.data?.message || "Could not check delivery for this address. Please try again.");
          return false;
        }
        if (!deliveryCheck?.isDeliverable) {
          toast.error(deliveryCheck?.warning || "This item cannot be delivered to the selected address.");
          return false;
        }
      }

      const isRefurb = isRefurbishedItem(product);
      const variantSku = forceVariantSku ?? String(product?.variantSku || product?.variantName || "").trim();
      const key = `${id}::${variantSku || ""}`;
      const { price, salePrice, variantName, variantImage } = resolveVariantPricing(product, variantSku);

      const availableStock = resolveVariantStock(product, variantSku);
      if (defaultQuantity > 0 && availableStock <= 0) {
        toast.error("This product is currently sold out.");
        return false;
      }
      const existingCartItem = cartRef.current.find((item) => lineKey(item) === key);
      const targetQty = (existingCartItem?.quantity || 0) + defaultQuantity;
      const maxAllowed = availableStock > 0 ? Math.min(availableStock, 10) : 0;
      if (defaultQuantity > 0 && targetQty > availableStock) {
        toast.error(`You cannot add more than available stock (${availableStock} units)`);
        return false;
      }
      if (defaultQuantity > 0 && targetQty > maxAllowed) {
        toast.error(`Maximum allowed order quantity is ${maxAllowed} units per item`);
        return false;
      }

      // show the change at once
      setCart((prev) => {
        const existingItem = prev.find((item) => lineKey(item) === key);
        if (existingItem) {
          const addonsOnly = options.kitAddons && defaultQuantity === 0;
          return prev.map((item) => {
            if (lineKey(item) !== key) return item;
            if (addonsOnly) return { ...item, kitAddons: options.kitAddons };
            return {
              ...item,
              conditionType: isRefurb ? "refurbished" : item.conditionType || "new",
              quantity: item.quantity + defaultQuantity,
              ...(options.kitAddons ? { kitAddons: options.kitAddons } : {}),
            };
          });
        }
        if (defaultQuantity < 1) return prev;
        return [
          ...prev,
          {
            ...product,
            id,
            conditionType: isRefurb ? "refurbished" : product.conditionType || "new",
            variantSku,
            variantName,
            price,
            salePrice,
            quantity: defaultQuantity,
            image: variantImage || product.image || product.mainImage,
            ...(options.kitAddons ? { kitAddons: options.kitAddons } : {}),
          },
        ];
      });

      if (isAuthenticated) {
        pendingRef.current += 1;
        try {
          const payload = { productId: id, variantSku, quantity: defaultQuantity, pincode: destinationPincode };
          if (options.kitAddons) payload.kitAddons = options.kitAddons;
          if (Number.isFinite(currentLocation?.latitude) && Number.isFinite(currentLocation?.longitude)) {
            payload.lat = currentLocation.latitude;
            payload.lng = currentLocation.longitude;
          }
          const response = await customerApi.addToCart(payload);
          pendingRef.current -= 1;
          syncCart(response.data.result.items);
        } catch (error) {
          pendingRef.current -= 1;
          toast.error(error?.response?.data?.message || "Could not add item to cart for your delivery location");
          if (pendingRef.current === 0) await fetchCart();
          return false;
        }
      }
      return true;
    },
    [currentLocation, isAuthenticated, syncCart, fetchCart],
  );

  const updateQuantity = useCallback(
    async (productId, delta, variantSku = "") => {
      const sku = String(variantSku || "").trim();
      const key = `${productId}::${sku}`;
      const currentItem = cartRef.current.find((item) => lineKey(item) === key);
      if (!currentItem) return;
      if (delta > 0) {
        const availableStock = resolveVariantStock(currentItem, sku);
        const maxAllowed = availableStock > 0 ? Math.min(availableStock, 10) : 0;
        if (currentItem.quantity + delta > availableStock) {
          toast.error(`You cannot add more than available stock (${availableStock} units)`);
          return;
        }
        if (currentItem.quantity + delta > maxAllowed) {
          toast.error(`Maximum allowed order quantity is ${maxAllowed} units per item`);
          return;
        }
      }
      const newQty = Math.max(0, currentItem.quantity + delta);
      if (newQty === 0) {
        removeFromCart(productId, sku);
        return;
      }
      setCart((prev) => prev.map((item) => (lineKey(item) === key ? { ...item, quantity: newQty } : item)));
      if (!isAuthenticated) return;
      pendingRef.current += 1;
      try {
        const response = await customerApi.updateCartQuantity({ productId, quantity: newQty, variantSku: sku });
        pendingRef.current -= 1;
        syncCart(response.data.result.items);
      } catch {
        pendingRef.current -= 1;
        if (pendingRef.current === 0) fetchCart();
      }
    },
    [isAuthenticated, removeFromCart, syncCart, fetchCart],
  );

  const clearCart = useCallback(async () => {
    if (isAuthenticated) {
      try {
        await customerApi.clearCart();
        setCart([]);
      } catch {
        // the cart stays as it is
      }
    } else {
      setCart([]);
    }
  }, [isAuthenticated]);

  const groceryCart = useMemo(() => cart.filter((i) => !isRefurbishedItem(i)), [cart]);
  const refurbishedCart = useMemo(() => cart.filter((i) => isRefurbishedItem(i)), [cart]);

  const clearCartSection = useCallback(
    async (sectionType) => {
      const isRefurb = sectionType === "refurbished";
      const itemsToRemove = isRefurb ? refurbishedCart : groceryCart;
      const remainingItems = isRefurb ? groceryCart : refurbishedCart;
      if (!itemsToRemove.length) return;
      setCart(remainingItems);
      if (!isAuthenticated) return;
      try {
        if (remainingItems.length === 0) await customerApi.clearCart();
        else {
          for (const item of itemsToRemove) await customerApi.removeFromCart(item.id || item._id, String(item.variantSku || "").trim());
        }
      } catch {
        fetchCart();
      }
    },
    [groceryCart, refurbishedCart, isAuthenticated, fetchCart],
  );

  const value = useMemo(
    () => ({
      cart,
      groceryCart,
      refurbishedCart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      clearCartSection,
      fetchCart,
      cartTotal: calculateTotal(cart),
      cartCount: calculateCount(cart),
      groceryCartTotal: calculateTotal(groceryCart),
      groceryCartCount: calculateCount(groceryCart),
      refurbishedCartTotal: calculateTotal(refurbishedCart),
      refurbishedCartCount: calculateCount(refurbishedCart),
      loading,
    }),
    [cart, groceryCart, refurbishedCart, addToCart, removeFromCart, updateQuantity, clearCart, clearCartSection, fetchCart, loading],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

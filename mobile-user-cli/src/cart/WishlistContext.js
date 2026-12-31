import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { customerApi } from "../api/customerApi";
import { useAuth } from "../auth/AuthContext";
import { subscribeLive } from "../live/live";

// Port of frontend/src/modules/customer/context/WishlistContext.jsx.
const WISHLIST_KEY = "wishlist";
const WishlistContext = createContext(null);
export const useWishlist = () => useContext(WishlistContext);

const idOf = (item) => String(item?.id || item?._id || item?.productId || (typeof item === "string" ? item : "")).trim();

const mapWishlistProduct = (p) => {
  if (!p) return null;
  return {
    ...p,
    id: p._id ? String(p._id) : p.id || "",
    conditionType: p.conditionType || "new",
    image: p.mainImage || p.image,
  };
};

export function WishlistProvider({ children }) {
  const { isAuthenticated, ready } = useAuth();
  const [wishlist, setWishlist] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isFullDataFetched, setIsFullDataFetched] = useState(false);
  const guestLoadedRef = useRef(false);

  const fetchWishlistIds = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const response = await customerApi.getWishlist({ idsOnly: true });
      const products = response.data.result.products || [];
      setWishlist(products.map((p) => (typeof p === "string" ? { id: p, _id: p } : mapWishlistProduct(p))).filter(Boolean));
      setIsFullDataFetched(false);
    } catch {
      // keep what we have
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const fetchFullWishlist = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const response = await customerApi.getWishlist({ idsOnly: false });
      setWishlist((response.data.result.products || []).map(mapWishlistProduct).filter(Boolean));
      setIsFullDataFetched(true);
    } catch {
      // keep what we have
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    if (isAuthenticated) {
      AsyncStorage.removeItem(WISHLIST_KEY).catch(() => {});
      guestLoadedRef.current = false;
      fetchWishlistIds();
    } else {
      AsyncStorage.getItem(WISHLIST_KEY)
        .then((raw) => {
          if (!alive) return;
          let parsed = [];
          try {
            parsed = raw ? JSON.parse(raw) : [];
          } catch {
            parsed = [];
          }
          setWishlist(Array.isArray(parsed) ? parsed : []);
          setIsFullDataFetched(true);
        })
        .catch(() => {})
        .finally(() => {
          guestLoadedRef.current = true;
        });
    }
    return () => {
      alive = false;
    };
  }, [isAuthenticated, ready, fetchWishlistIds]);

  // a product changed or was removed: read the saved list again, without a spinner
  const fullRef = useRef(false);
  fullRef.current = isFullDataFetched;
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    return subscribeLive((topics) => {
      if (!topics.includes("catalog")) return;
      const full = fullRef.current;
      customerApi
        .getWishlist({ idsOnly: !full })
        .then((response) => {
          const products = response.data.result.products || [];
          setWishlist(products.map((p) => (typeof p === "string" ? { id: p, _id: p } : mapWishlistProduct(p))).filter(Boolean));
        })
        .catch(() => {});
    });
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated || !guestLoadedRef.current) return;
    AsyncStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist)).catch(() => {});
  }, [wishlist, isAuthenticated]);

  const isInWishlist = useCallback(
    (productId) => {
      if (!productId) return false;
      const target = (typeof productId === "object" ? String(productId?._id || productId?.id || "") : String(productId)).trim();
      if (!target) return false;
      return wishlist.some((item) => idOf(item) === target);
    },
    [wishlist],
  );

  const toggleWishlist = useCallback(
    async (product) => {
      const id = product?.id || product?._id || (typeof product === "string" ? product : null);
      if (!id) return;
      const currentlyIn = isInWishlist(id);
      // heart changes at once
      setWishlist((prev) =>
        currentlyIn
          ? prev.filter((item) => idOf(item) !== String(id).trim())
          : [...prev, { ...(typeof product === "object" ? product : {}), id: String(id), _id: String(id), conditionType: product?.conditionType || "new" }],
      );
      if (isAuthenticated) {
        try {
          const response = await customerApi.toggleWishlist({ productId: String(id) });
          setWishlist((response.data.result.products || []).map(mapWishlistProduct).filter(Boolean));
          setIsFullDataFetched(true);
        } catch {
          fetchWishlistIds();
        }
      }
    },
    [isAuthenticated, isInWishlist, fetchWishlistIds],
  );

  const addToWishlist = useCallback(
    async (product) => {
      const id = product?.id || product?._id || (typeof product === "string" ? product : null);
      if (!id || isInWishlist(id)) return;
      await toggleWishlist(product);
    },
    [isInWishlist, toggleWishlist],
  );

  const removeFromWishlist = useCallback(
    async (productId) => {
      const id = productId?.id || productId?._id || (typeof productId === "string" ? productId : null);
      if (!id || !isInWishlist(id)) return;
      await toggleWishlist(typeof productId === "object" ? productId : { id });
    },
    [isInWishlist, toggleWishlist],
  );

  const clearWishlist = useCallback(() => setWishlist([]), []);

  const value = useMemo(
    () => ({
      wishlist,
      addToWishlist,
      removeFromWishlist,
      toggleWishlist,
      isInWishlist,
      clearWishlist,
      fetchFullWishlist,
      isFullDataFetched,
      count: wishlist.length,
      loading,
    }),
    [wishlist, addToWishlist, removeFromWishlist, toggleWishlist, isInWishlist, clearWishlist, fetchFullWishlist, isFullDataFetched, loading],
  );
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

import React, { useState, useEffect } from "react";
import { customerApi } from "../../services/customerApi";
import ProductCard from "../shared/ProductCard";
import { useTranslation } from "@core/context/LanguageContext";
import { useDynamicTranslation } from "@/core/hooks/useDynamicTranslation";

const getItems = (response) => {
  const data = response?.data || response;
  const result = data?.result;
  return Array.isArray(data?.results)
    ? data.results
    : Array.isArray(result?.items)
    ? result.items
    : Array.isArray(result)
    ? result
    : [];
};

// "New Arrivals": a row of the normal product cards that scrolls sideways (same design as the app).
// headerId: only the newest products of that header category (header category page).
const caches = new Map(); // "all" or the header id -> { list, time }

const NewArrivalsSection = ({ latitude, longitude, headerId = "" }) => {
  const cacheKey = String(headerId || "all");
  const [products, setProducts] = useState(() => caches.get(cacheKey)?.list || []);
  const [displayProducts, setDisplayProducts] = useState(() => caches.get(cacheKey)?.list || []);
  const [isLoading, setIsLoading] = useState(() => !(caches.get(cacheKey)?.list || []).length);
  const [retryCount, setRetryCount] = useState(0);
  const { language } = useTranslation();
  const { translateObject } = useDynamicTranslation();

  useEffect(() => {
    const handleCmsRefresh = () => caches.clear();
    window.addEventListener("anushkakart:cms_updated", handleCmsRefresh);
    return () => window.removeEventListener("anushkakart:cms_updated", handleCmsRefresh);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const memo = caches.get(cacheKey);
    if (memo && memo.list.length > 0) {
      setProducts(memo.list);
      if (Date.now() - memo.time < 120000) {
        setIsLoading(false);
        return undefined;
      }
    } else {
      setProducts([]);
    }

    (async () => {
      if (!memo || memo.list.length === 0) setIsLoading(true);
      try {
        const params = { newArrivals: "true", sort: "newest", conditionType: "all", limit: 30, page: 1 };
        if (headerId) params.headerId = headerId;
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          params.lat = latitude;
          params.lng = longitude;
        }
        const res = await customerApi.getProducts(params);
        if (cancelled) return;
        const formatted = getItems(res).slice(0, 30).map((p) => ({
          ...p,
          id: p._id || p.id,
          image: p.mainImage || p.variants?.[0]?.images?.[0] || p.image || "",
          price: Number(p.salePrice || p.price) || 0,
          originalPrice: Number(p.price || p.variants?.[0]?.price) || 0,
          rating: Number(p.rating) > 0 ? Number(p.rating) : 5.0,
        }));
        caches.set(cacheKey, { list: formatted, time: Date.now() });
        setProducts(formatted);
        if (formatted.length === 0 && retryCount < 2) setTimeout(() => !cancelled && setRetryCount((n) => n + 1), 3000);
      } catch (error) {
        console.error("Failed to load new arrivals:", error);
        if (!cancelled) {
          setProducts([]);
          if (retryCount < 2) setTimeout(() => !cancelled && setRetryCount((n) => n + 1), 3000);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, retryCount, headerId, cacheKey]);

  useEffect(() => {
    if (language === "en" || products.length === 0) {
      setDisplayProducts(products);
      return undefined;
    }
    let isMounted = true;
    (async () => {
      try {
        const translated = await translateObject(products, ["name", "weight"]);
        if (isMounted) setDisplayProducts(translated);
      } catch {
        if (isMounted) setDisplayProducts(products);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [language, products]);

  if (isLoading && products.length === 0) {
    return (
      <section className="mx-auto mt-5 w-full max-w-[1100px]" aria-label="Loading New Arrivals">
        <div className="mx-4 h-[22px] w-36 animate-pulse rounded-md bg-slate-100" />
        <div className="mt-2.5 flex gap-3 overflow-hidden px-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-[250px] w-[calc((100vw-32px-12px)/2.15)] shrink-0 animate-pulse rounded-xl bg-slate-100 md:w-[190px]" />
          ))}
        </div>
      </section>
    );
  }

  if (displayProducts.length === 0) return null;

  return (
    <section className="mx-auto mt-5 w-full max-w-[1100px]" aria-label="New Arrivals" data-testid="new-arrivals">
      <h2 className="px-4 text-[20px] font-bold leading-[26px] tracking-tight text-slate-900">New Arrivals</h2>
      <div className="mt-2.5 flex gap-3 overflow-x-auto px-4 pb-1.5 no-scrollbar">
        {displayProducts.map((product, i) => (
          <div key={product.id || product._id} className="w-[calc((100vw-32px-12px)/2.15)] shrink-0 md:w-[190px]">
            <ProductCard product={product} priority={i < 3} />
          </div>
        ))}
      </div>
    </section>
  );
};

export default React.memo(NewArrivalsSection);

import { useCallback } from "react";
import { useRouter } from "../navigation/router";
import { onLiveClear } from "../live/live";

// Web ProductDetailContext.openProduct: the product opens as a sheet over the page. In the app it is the
// route /product/[id]. The list item is kept in memory so the page can show it at once while the full
// product loads (same idea as the web productSummaryCache).
const productSummaryCache = new Map();
// a changed or removed product must not be shown from a remembered copy
onLiveClear((topics) => topics.includes("catalog") && productSummaryCache.clear());

// the full product of every page opened (ProductDetail fills it; src/restore fills it after Android closed the app)
export const fullProductCache = new Map();
onLiveClear((topics) => topics.includes("catalog") && fullProductCache.clear());
export const rememberFullProduct = (idOrSlug, product) => {
  fullProductCache.set(String(idOrSlug), product);
  cacheProduct(product);
};

export const getCachedProduct = (idOrSlug) => productSummaryCache.get(String(idOrSlug));
const hasOptions = (p) => Array.isArray(p?.variantOptions) && p.variantOptions.length > 0;
export const cacheProduct = (product) => {
  if (!product) return;
  const put = (key) => {
    const old = productSummaryCache.get(key);
    // a short copy (wishlist) must not replace a full one that knows the variant options
    if (old && hasOptions(old) && !hasOptions(product)) return;
    productSummaryCache.set(key, product);
  };
  const pid = product._id || product.id;
  if (pid) put(String(pid));
  if (product.slug) put(String(product.slug));
};

export function useOpenProduct() {
  const router = useRouter();
  return useCallback(
    (product) => {
      if (!product) return;
      cacheProduct(product);
      const idOrSlug = product.slug || product._id || product.id;
      if (idOrSlug) router.push({ pathname: "/product/[id]", params: { id: String(idOrSlug) } });
    },
    [router],
  );
}

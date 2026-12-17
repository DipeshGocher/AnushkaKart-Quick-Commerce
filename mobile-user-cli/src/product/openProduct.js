import { useCallback } from "react";
import { useRouter } from "../navigation/router";

// Web ProductDetailContext.openProduct: the product opens as a sheet over the page. In the app it is the
// route /product/[id]. The list item is kept in memory so the page can show it at once while the full
// product loads (same idea as the web productSummaryCache).
const productSummaryCache = new Map();

export const getCachedProduct = (idOrSlug) => productSummaryCache.get(String(idOrSlug));
export const cacheProduct = (product) => {
  if (!product) return;
  const pid = product._id || product.id;
  if (pid) productSummaryCache.set(String(pid), product);
  if (product.slug) productSummaryCache.set(String(product.slug), product);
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

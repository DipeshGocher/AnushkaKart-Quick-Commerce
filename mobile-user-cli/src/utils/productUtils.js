import { cardVariant } from "./variantMatrix";

// Ported from frontend/src/core/utils/productUrl.js (price + variant text; URL building is not needed in the app).

export function getProductVariantText(product) {
  if (!product) return "1 unit";
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const firstVariant = variants[0];
  const variantName = String(firstVariant?.name || product.variantName || "").trim();
  if (
    variantName &&
    !/^default$/i.test(variantName) &&
    !/^standard$/i.test(variantName) &&
    !/^normal$/i.test(variantName) &&
    !/^none$/i.test(variantName)
  ) {
    return variantName;
  }
  const weight = String(product.weight || "").trim();
  if (weight && !/^1\s*unit$/i.test(weight)) return weight;
  const unit = String(product.unit || "").trim();
  if (unit) return /^\d+/i.test(unit) ? unit : `1 ${unit}`;
  if (weight) return weight;
  return "1 unit";
}

export function getProductPriceInfo(product) {
  if (!product) return { currentPrice: 0, originalPrice: 0, hasDiscount: false, discountPercent: 0 };
  const v = cardVariant(product) || undefined;
  const vSalePrice = Number(v?.salePrice || 0);
  const vPrice = Number(v?.price || 0);
  const rootSalePrice = Number(product.salePrice || 0);
  const rootPrice = Number(product.price || 0);
  const rootOriginalPrice = Number(product.originalPrice || 0);

  let currentPrice = rootPrice;
  let originalPrice = rootOriginalPrice > 0 ? rootOriginalPrice : rootPrice;

  if (vPrice > 0) {
    if (vSalePrice > 0 && vPrice > vSalePrice) {
      currentPrice = vSalePrice;
      originalPrice = vPrice;
    } else {
      currentPrice = vPrice;
      const vOriginal = Number(v?.originalPrice || 0);
      originalPrice = vOriginal > vPrice ? vOriginal : vPrice;
    }
  } else if (rootSalePrice > 0 && rootPrice > rootSalePrice) {
    currentPrice = rootSalePrice;
    originalPrice = rootPrice;
  } else if (originalPrice === 0 && currentPrice > 0) {
    originalPrice = currentPrice;
  }

  const hasDiscount = originalPrice > currentPrice && currentPrice > 0;
  const discountPercent = hasDiscount ? Math.round(((originalPrice - currentPrice) / originalPrice) * 100) : 0;
  return { currentPrice, originalPrice, hasDiscount, discountPercent };
}

// "₹1,299" like Intl en-IN INR with 0 decimals (Intl currency formatting is not reliable on every Android JS engine).
export function formatPrice(value) {
  const n = Math.round(Number(value) || 0);
  const s = String(Math.abs(n));
  let out;
  if (s.length <= 3) out = s;
  else {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    out = `${rest},${last3}`;
  }
  return `${n < 0 ? "-" : ""}₹${out}`;
}

export function formatCount(value) {
  const n = Math.round(Number(value) || 0);
  const s = String(Math.abs(n));
  if (s.length <= 3) return s;
  return `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${s.slice(-3)}`;
}

// Rating review count shown on the card (web ProductCard formatReviewCount, same deterministic fallback).
export function formatReviewCount(count, id) {
  const num = Number(count);
  if (Number.isFinite(num) && num > 0) return formatCount(num);
  let hash = 0;
  const str = String(id || "product");
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return formatCount(Math.abs(hash % 45000) + 1200);
}

export function extractItems(response) {
  const data = response?.data || response;
  const result = data?.result;
  return Array.isArray(data?.results)
    ? data.results
    : Array.isArray(result?.items)
    ? result.items
    : Array.isArray(result)
    ? result
    : [];
}

export const isRefurbishedItem = (item) => {
  if (!item) return false;
  if (item.conditionType === "new" && item.catalogType !== "refurbished") return false;
  return (
    item.conditionType === "refurbished" ||
    item.catalogType === "refurbished" ||
    item.isRefurbished === true ||
    item.category?.catalogType === "refurbished" ||
    item.header?.catalogType === "refurbished"
  );
};

export const resolveVariantStock = (product, variantSku = "") => {
  if (!product) return 0;
  const normalizedKey = String(variantSku || "").trim();
  if (Array.isArray(product?.variants) && product.variants.length > 0) {
    if (normalizedKey) {
      const hit = product.variants.find((v) => {
        const sku = String(v?.sku || "").trim();
        const name = String(v?.name || "").trim();
        return (
          (sku && sku.toLowerCase() === normalizedKey.toLowerCase()) ||
          (!sku && name.toLowerCase() === normalizedKey.toLowerCase()) ||
          name.toLowerCase() === normalizedKey.toLowerCase()
        );
      });
      if (hit) return Math.max(0, typeof hit.stock === "number" ? hit.stock : Number(hit.stock ?? 0));
      return 0;
    }
    const hasAnyInStock = product.variants.some((v) => (typeof v?.stock === "number" ? v.stock : Number(v?.stock ?? 0)) > 0);
    if (!hasAnyInStock) return 0;
    const firstStock = product.variants[0]?.stock;
    if (typeof firstStock === "number") return Math.max(0, firstStock);
  }
  return Math.max(0, Number(product?.availableStock ?? product?.stock ?? 0));
};

/**
 * Picture shown for a cart / buy-now line: the product main photo. The photo of the chosen variant is used only when the
 * variants really have different photos (e.g. colours); a product with one variant, or the same photo on every variant,
 * keeps its main photo.
 */
export const lineImageFor = (product, variant) => {
  const first = (v) => (Array.isArray(v?.images) && v.images.length > 0 ? v.images[0] : v?.image || "");
  const main = product?.mainImage || product?.image || (Array.isArray(product?.images) ? product.images[0] : "") || "";
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const distinct = new Set(variants.map(first).filter(Boolean));
  const own = first(variant);
  return distinct.size > 1 && own ? own : main || own;
};

// Port of the parts of frontend/src/modules/customer/utils/headerTheme.js that the app screens use.
export function shiftHex(hex, amount) {
  if (!hex || typeof hex !== "string" || !hex.startsWith("#")) return hex;
  const normalized = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const value = normalized.slice(1);
  if (value.length !== 6) return hex;
  const clamp = (num) => Math.max(0, Math.min(255, num + amount));
  const r = clamp(parseInt(value.slice(0, 2), 16));
  const g = clamp(parseInt(value.slice(2, 4), 16));
  const b = clamp(parseInt(value.slice(4, 6), 16));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export const CATEGORY_CARD_BG = "#f4f4f4";
export const CATEGORY_CARD_BORDER = "#e5e7eb";
export const FLIPKART_BLUE_PURPLE = ["#0A24AC", "#3023C0", "#681FD6"];
export const DEFAULT_HEADER_COLOR = "linear-gradient(180deg, #0A24AC 0%, #3023C0 45%, #681FD6 100%)";

export function getBaseHexColor(color) {
  if (!color || typeof color !== "string") return "#0A24AC";
  if (color.startsWith("#")) return color;
  const match = color.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/);
  return match ? match[0] : "#0A24AC";
}

const isAllCategory = (category) =>
  !category || category._id === "all" || category.id === "all" || String(category.slug || "").toLowerCase() === "all" || String(category.name || "").toLowerCase() === "all";

export function getCategoryHeaderColor(category, categories = []) {
  const allCat = (Array.isArray(categories) && categories.find((c) => isAllCategory(c))) || (isAllCategory(category) ? category : null);
  const rawColor = allCat?.headerColor || category?.headerColor;
  if (rawColor && typeof rawColor === "string" && rawColor.trim()) {
    const trimmed = rawColor.trim();
    if (trimmed === "#0b1a8e" || trimmed === "#1e293b" || trimmed === "#2875E8") return DEFAULT_HEADER_COLOR;
    return trimmed;
  }
  return DEFAULT_HEADER_COLOR;
}

// dealPrice.js: no sale price -> normal price only; a sale price -> it, with the real price struck through
export function dealPriceView(product, getProductPriceInfo) {
  const { currentPrice, originalPrice, hasDiscount, discountPercent } = getProductPriceInfo(product);
  return { currentPrice, originalPrice: hasDiscount ? originalPrice : 0, hasDiscount, discountPercent: hasDiscount ? discountPercent : 0 };
}

// topDealsSelection.js
const idOf = (p) => String(p?._id || p?.id || p || "");
export function pickTopDealProducts({ products = [], selected = [], limit = 16 } = {}) {
  const list = Array.isArray(products) ? products : [];
  const chosenIds = (Array.isArray(selected) ? selected : []).map(idOf).filter(Boolean);
  const byId = new Map(list.map((p) => [idOf(p), p]));
  for (const entry of Array.isArray(selected) ? selected : []) {
    if (entry && typeof entry === "object" && (entry._id || entry.id)) {
      const id = idOf(entry);
      if (!byId.has(id)) byId.set(id, entry);
    }
  }
  const seen = new Set();
  const explicit = [];
  for (const id of chosenIds) {
    const product = byId.get(id);
    if (product && !seen.has(id)) {
      seen.add(id);
      explicit.push(product);
    }
  }
  const marked = list.filter((p) => (p.isTopDeal === true || p.isTopDeal === "true") && !seen.has(idOf(p)));
  return [...explicit, ...marked].slice(0, limit);
}

// Which brands belong to what the customer typed. Same file in the web and the app.
const compact = (v) => String(v || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

/**
 * Brands for the suggestion row: those whose name matches a typed word, then the brands of the products found.
 * "apple" -> Apple, "app" -> Apple, "ai nova" -> AI+.
 */
export function suggestBrands(query, brands = [], products = [], limit = 10) {
  const words = String(query || "").trim().split(/\s+/).map(compact).filter(Boolean);
  const whole = words.join("");
  if (!whole) return [];
  const list = (Array.isArray(brands) ? brands : []).filter((b) => b?.slug && compact(b.name));
  const matches = list.filter((b) => {
    const name = compact(b.name);
    // typed without a space ("ainova"): the brand name followed by at least three more letters
    const joined = whole.startsWith(name) && (name.length >= 3 || whole.length >= name.length + 3);
    return words.some((w) => w === name || (w.length >= 2 && name.startsWith(w))) || joined;
  });
  const ofProducts = (Array.isArray(products) ? products : []).map((p) => p?.brandStore).filter((b) => b?.slug);
  const seen = new Set();
  return [...matches, ...ofProducts].filter((b) => !seen.has(b.slug) && seen.add(b.slug)).slice(0, limit);
}

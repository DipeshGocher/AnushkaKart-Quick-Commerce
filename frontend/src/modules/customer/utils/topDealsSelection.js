/**
 * Which products appear in a category page's "Top Deals" row.
 *
 * ONLY products the owner chose on purpose:
 *   1. the products ticked in Admin, Hero & Page Banners, Top Deals (in the order they were chosen),
 *   2. the products that have the "Top Deal" tick in their own product form.
 * Nothing is added by itself: not the products that happen to have a sale price, and not other products of the
 * category to fill the row. With nothing chosen the list is empty and the whole section is hidden.
 *
 * @param {object} args
 * @param {Array<object>} args.products   the products of this category page
 * @param {Array<object|string>} args.selected  what the admin ticked: ids, or product objects the server filled in
 * @param {number} [args.limit]
 */
const idOf = (p) => String(p?._id || p?.id || p || "");

export function pickTopDealProducts({ products = [], selected = [], limit = 16 } = {}) {
  const list = Array.isArray(products) ? products : [];
  const chosenIds = (Array.isArray(selected) ? selected : []).map(idOf).filter(Boolean);

  // the products we know about; a ticked product that is not in this page's list comes from the server's copy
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

  const marked = list.filter((p) => {
    const id = idOf(p);
    return (p.isTopDeal === true || p.isTopDeal === "true") && !seen.has(id);
  });

  return [...explicit, ...marked].slice(0, limit);
}

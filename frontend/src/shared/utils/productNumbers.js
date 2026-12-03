/**
 * Price / stock rules of the product forms (the server checks the same rules again).
 *   price more than 0, stock a whole number 0 or more, sale price not above the price.
 */

const blank = (v) => v === undefined || v === null || String(v).trim() === "";

/** Message for the first problem of a variant (the main one or any other), or null when it is fine. */
export function checkVariantNumbers(variant, label = "") {
  const who = label ? `${label}: ` : "";
  const v = variant || {};
  const price = blank(v.price) ? NaN : Number(v.price);
  if (!(Number.isFinite(price) && price > 0)) return `${who}Price must be more than ₹0.`;
  const stock = blank(v.stock) ? NaN : Number(v.stock);
  if (!(Number.isInteger(stock) && stock >= 0)) return `${who}Stock must be a whole number, 0 or more.`;
  if (!blank(v.salePrice)) {
    const sale = Number(v.salePrice);
    if (!(Number.isFinite(sale) && sale >= 0)) return `${who}Sale price must be 0 or more (leave it empty for no discount).`;
    if (sale > price) return `${who}Sale price cannot be more than the price.`;
  }
  return null;
}

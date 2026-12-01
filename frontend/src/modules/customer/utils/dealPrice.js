import { getProductPriceInfo } from "@/core/utils/productUrl";

/**
 * The price a customer sees on a "Top Deals" card.
 *
 *   no sale price (it is 0 / empty)  -> the normal price only, nothing struck through
 *   a sale price below the price     -> the sale price, with the real price struck through and the % off
 *
 * A product that has no sale price stores salePrice = 0. That 0 must never be shown as the selling price
 * (it used to turn a 1000 rupee phone into "₹0" with "₹1000" struck through).
 */
export function dealPriceView(product) {
  const { currentPrice, originalPrice, hasDiscount, discountPercent } = getProductPriceInfo(product);
  return {
    currentPrice,
    // only shown (struck through) when there is a real discount
    originalPrice: hasDiscount ? originalPrice : 0,
    hasDiscount,
    discountPercent: hasDiscount ? discountPercent : 0,
  };
}

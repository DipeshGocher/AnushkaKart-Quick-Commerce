// "Buy now" item for the checkout. The web keeps it in sessionStorage + router state; the app keeps it in memory
// (a Buy Now is one short trip: product page -> checkout, so it needs no storage that survives a restart).
let directBuyItem = null;
let directBuyMeta = null;

export const setDirectBuy = (item, meta = {}) => {
  directBuyItem = item;
  directBuyMeta = meta;
};
export const getDirectBuy = () => ({ item: directBuyItem, meta: directBuyMeta || {} });
export const clearDirectBuy = () => {
  directBuyItem = null;
  directBuyMeta = null;
};

import { pickTopDealProducts } from "./topDealsSelection";

// A product that is gone, switched off or not approved must never be shown as a deal.
export const isSellable = (p) =>
  !!p && p.isDeleted !== true && (!p.status || p.status === "active") && (!p.approvalStatus || p.approvalStatus === "approved");

// Products the admin picked in Admin CMS > Page Content > Deals of the Day. `selected` is the list the hero config
// sends (populated products, or ids); `products` are extra candidates.
export function pickDealProducts({ selected = [], products = [], limit = 16 } = {}) {
  return pickTopDealProducts({ products, selected, limit: limit * 2 })
    .filter(isSellable)
    .slice(0, limit);
}

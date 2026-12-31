import { SITE_URL } from "../config";

// Where a tapped push notification should open. The backend sends data.link as a full https URL
// (https://<site>/seller/inventory?productId=...  or  https://<site>/orders/<id>) and data.orderId.
// Only links of our own site (or plain paths) are followed, and only to pages that exist in this app.
const PAGES = ["orders", "returns", "products", "inventory", "earnings", "withdrawals", "profile", "tracking"];

const hostOf = (url) => {
  const m = /^https?:\/\/([^/?#:]+)/i.exec(String(url || ""));
  return m ? m[1].toLowerCase().replace(/^www\./, "") : "";
};

export function routeFromNotificationData(data) {
  const d = data && typeof data === "object" ? data : {};
  const link = String(d.link || d.deepLink || "").trim();
  let path = "";
  if (link.startsWith("/")) {
    path = link;
  } else if (/^https?:\/\//i.test(link) && hostOf(link) === hostOf(SITE_URL)) {
    // a link to another site is never followed; the order number below still opens the orders
    const m = /^https?:\/\/[^/]+(\/[^#]*)?/i.exec(link);
    path = (m && m[1]) || "/";
  }
  if (path) {
    const [pathname, query] = path.split("?");
    const parts = pathname.replace(/^\/seller(?=\/|$)/, "").split("/").filter(Boolean);
    const page = parts[0] || "";
    if (PAGES.includes(page)) return `/${page}${query ? `?${query}` : ""}`;
  }
  if (String(d.orderId || "").trim()) return "/orders";
  return null;
}

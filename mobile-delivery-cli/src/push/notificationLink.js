import { SITE_URL } from "../config";

// Where a tapped push notification should open. The backend sends data.orderId and data.link (a full https URL).
// Only links of our own site are followed. A notification about an order opens that order; anything else opens the
// notification list.
const hostOf = (url) => {
  const m = /^https?:\/\/([^/?#:]+)/i.exec(String(url || ""));
  return m ? m[1].toLowerCase().replace(/^www\./, "") : "";
};

const PAGES = ["history", "earnings", "profile", "notifications", "cod-cash"];

export function routeFromNotificationData(data) {
  const d = data && typeof data === "object" ? data : {};
  const link = String(d.link || d.deepLink || "").trim();
  let path = "";
  if (link.startsWith("/")) path = link;
  else if (/^https?:\/\//i.test(link) && hostOf(link) === hostOf(SITE_URL)) {
    // a link to another site is never followed; the order number below still opens the order
    const m = /^https?:\/\/[^/]+(\/[^#]*)?/i.exec(link);
    path = (m && m[1]) || "/";
  }
  if (path) {
    const parts = path.split("?")[0].replace(/^\/delivery(?=\/|$)/, "").split("/").filter(Boolean);
    if (PAGES.includes(parts[0])) return `/${parts.join("/")}`;
  }
  const orderId = String(d.orderId || "").trim();
  if (orderId) return `/order-details/${encodeURIComponent(orderId)}`;
  return "/notifications";
}

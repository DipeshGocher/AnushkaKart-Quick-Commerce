import { SITE_URL } from "../config";

// Where a tapped push notification should open. The backend sends data.link as a full https URL
// (https://<site>/orders/<id>) and data.orderId. Only links of our own site (or plain paths) are followed,
// and only to pages that exist in this app.
const ALLOWED = /^\/(header|orders|support|help|chat|wallet|notifications|transactions|offers|product|profile|wishlist|cart|categories|category|products|store|brand)(\/|$)/;

const hostOf = (url) => {
  const m = /^https?:\/\/([^/?#:]+)/i.exec(String(url || ""));
  return m ? m[1].toLowerCase().replace(/^www\./, "") : "";
};

export function routeFromNotificationData(data) {
  const d = data && typeof data === "object" ? data : {};
  // money taken out of the refund wallet: there is no order to open
  if (String(d.eventType || "").startsWith("WALLET_")) return "/wallet";
  // order updates carry "link", the admin's own messages carry "deepLink"
  const link = String(d.link || d.deepLink || "").trim();
  let path = "";
  if (link.startsWith("/")) {
    path = link;
  } else if (/^https?:\/\//i.test(link)) {
    // never follow a link to another site; an order id below still opens that order inside the app
    if (hostOf(link) === hostOf(SITE_URL)) {
      const m = /^https?:\/\/[^/]+(\/[^#]*)?/i.exec(link);
      path = (m && m[1]) || "/";
    }
  }
  if (path && ALLOWED.test(path.split("?")[0])) return path;
  const orderId = String(d.orderId || "").trim();
  if (orderId) return `/orders/${encodeURIComponent(orderId)}`;
  return null;
}

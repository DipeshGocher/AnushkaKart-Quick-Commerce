import { Linking } from "react-native";

// Banner tap (web ExperienceBannerCarousel.handleBannerClick). Returns what the tap should do:
//  { type: "url", url } | { type: "header", id } | { type: "route", href } | null
export function resolveBannerLink(banner) {
  if (!banner) return null;
  const direct = banner.buttonLink || banner.link;
  const toPath = (raw) => {
    let route = String(raw || "").trim();
    if (/^https?:\/\//i.test(route)) {
      try {
        const u = new URL(route);
        route = u.pathname + u.search;
      } catch {
        // keep as typed
      }
    }
    return route;
  };
  if (direct) {
    if (/^https?:\/\//i.test(direct)) return { type: "url", url: direct };
    return { type: "route", href: direct };
  }
  if (!banner.linkType || banner.linkType === "none" || !banner.linkValue) return null;
  const value = String(banner.linkValue).trim();
  switch (banner.linkType) {
    case "url":
      return { type: "url", url: value };
    case "category":
      return { type: "route", href: `/category/${value}` };
    case "subcategory": {
      const route = toPath(value);
      return { type: "route", href: route.startsWith("/") ? route : `/category/sub/${route}` };
    }
    case "product": {
      const route = toPath(value);
      if (route.startsWith("/")) return { type: "route", href: route };
      if (route.startsWith("?")) {
        const p = new URLSearchParams(route.slice(1)).get("product");
        return p ? { type: "route", href: `/product/${p}` } : null;
      }
      return { type: "route", href: `/product/${route}` };
    }
    case "header":
      return { type: "header", id: value };
    default:
      return null;
  }
}

export function handleBannerPress(banner, { router, onSelectHeader } = {}) {
  const action = resolveBannerLink(banner);
  if (!action) return;
  if (action.type === "url") {
    if (/^https?:\/\//i.test(action.url)) Linking.openURL(action.url).catch(() => {});
  } else if (action.type === "header") onSelectHeader?.(action.id);
  else if (action.type === "route") router?.push(action.href);
}

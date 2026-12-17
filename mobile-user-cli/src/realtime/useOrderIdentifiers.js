import { useEffect, useMemo, useRef } from "react";

// Port of customer/hooks/useOrderIdentifiers.js: the URL id, order.orderId and checkoutGroupId can all name one order;
// realtime rooms are keyed on the canonical order.orderId.
const norm = (value) => String(value || "").trim();

export function resolveOrderIdentifiers(order, routeParam) {
  const route = norm(routeParam);
  const canonical = norm(order?.orderId);
  const group = norm(order?.checkoutGroupId);
  return {
    canonicalOrderId: canonical || route || null,
    lookupId: canonical || group || route || null,
    identifiers: Array.from(new Set([route, canonical, group].filter(Boolean))),
    extraRoomId: canonical && canonical !== route ? canonical : "",
  };
}

export function useOrderIdentifiers(routeParam, order) {
  const resolved = useMemo(() => resolveOrderIdentifiers(order, routeParam), [routeParam, order?.orderId, order?.checkoutGroupId]); // eslint-disable-line react-hooks/exhaustive-deps
  const identifiersRef = useRef(resolved.identifiers);
  useEffect(() => {
    identifiersRef.current = resolved.identifiers;
  }, [resolved.identifiers]);
  return { ...resolved, identifiersRef };
}

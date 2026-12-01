/**
 * The words on the header badge: the owner's own text from Layout & Branding, else "30 min".
 * (The badge is shown to every customer, as text only.)
 */
export const DEFAULT_DELIVERY_BADGE_TEXT = "30 min";

export function deliveryBadgeLabel({ adminText } = {}) {
  const own = typeof adminText === "string" ? adminText.trim() : "";
  return own || DEFAULT_DELIVERY_BADGE_TEXT;
}

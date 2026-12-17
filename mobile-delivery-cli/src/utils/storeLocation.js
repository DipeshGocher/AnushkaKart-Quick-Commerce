/**
 * Where the rider has to go to pick an order up: the seller's store.
 *
 * A seller record can be incomplete: no street address, or coordinates that were never set (the database
 * default is [0, 0], a point in the sea). The rider screen must still give the rider something to follow,
 * and must never send the rider to (0, 0).
 */
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);

/** GeoJSON [lng, lat] -> { lat, lng }, or null when missing, invalid or the unset default [0, 0]. */
export function storeCoords(seller) {
  const c = seller?.location?.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const lng = num(c[0]);
  const lat = num(c[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) < 1e-5 && Math.abs(lng) < 1e-5) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** "12 MG Road, Palasia, Indore, Madhya Pradesh 452001" from whatever parts the seller filled in. */
export function storeAddressText(seller) {
  if (!seller || typeof seller !== "object") return "";
  const parts = [];
  const add = (v) => {
    const t = typeof v === "string" ? v.trim() : "";
    if (t && !parts.some((p) => p.toLowerCase().includes(t.toLowerCase()))) parts.push(t);
  };
  add(seller.address);
  add(seller.locality);
  add(seller.city);
  add(seller.state);
  const pin = typeof seller.pincode === "string" ? seller.pincode.trim() : "";
  const text = parts.join(", ");
  if (!pin) return text;
  return text.includes(pin) ? text : text ? `${text} ${pin}` : pin;
}

export const storeDisplayName = (seller) =>
  (typeof seller?.shopName === "string" && seller.shopName.trim()) ||
  (typeof seller?.name === "string" && seller.name.trim()) ||
  "Store";

/**
 * Link that opens turn-by-turn navigation to the store:
 *   1. exact coordinates when the store has them,
 *   2. otherwise a Google Maps search for the store's name and address,
 *   3. otherwise null (the screen then tells the rider to call the store).
 */
export function storeNavigationUrl(seller) {
  const c = storeCoords(seller);
  if (c) return `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`;
  const address = storeAddressText(seller);
  if (address) {
    const query = [storeDisplayName(seller), address].filter(Boolean).join(", ");
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  return null;
}

/** What the pickup card shows, and whether the rider has any way to find the store. */
export function describeStore(seller) {
  const coords = storeCoords(seller);
  const address = storeAddressText(seller);
  return {
    name: storeDisplayName(seller),
    address,
    coords,
    canNavigate: Boolean(coords || address),
    // no street address, but the store is pinned on the map
    pinnedOnly: Boolean(coords && !address),
    phone: typeof seller?.phone === "string" ? seller.phone.trim() : "",
  };
}

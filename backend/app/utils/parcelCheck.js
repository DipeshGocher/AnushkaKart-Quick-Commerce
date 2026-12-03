/**
 * Parcel size checks for courier (Shiprocket) orders. Courier charges by the bigger of the real
 * weight and the box volume ((L x W x H) / 5000), so a missing or wrong weight / box size can end
 * in a weight penalty that is cut from the seller payout.
 */

const WEIGHT_RE = /^(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|kilograms|g|gm|grams?)$/;

/** "500g", "1.5 kg" -> kilograms, or null when the text is empty or not a clear weight. */
export function parseWeightKg(text) {
  const match = String(text || "").trim().toLowerCase().match(WEIGHT_RE);
  if (!match) return null;
  const value = Number(match[1]);
  if (!(value > 0)) return null;
  return match[2].startsWith("k") ? value : value / 1000;
}

const validSide = (n) => Number.isFinite(Number(n)) && Number(n) > 0;

/** More than this is a typing mistake (a wrong unit, an extra zero), not a real parcel. */
export const PARCEL_LIMITS = Object.freeze({ maxWeightKg: 100, maxSideCm: 200 });

const SIDE_LABEL = { length: "Length", breadth: "Width", height: "Height" };
const blank = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/**
 * What the client sent for weight / length / breadth / height. Empty is fine here (the product then waits as a
 * draft); something that is written but wrong gives a message. Only the fields that are sent are looked at.
 * @returns {string|null}
 */
export function checkParcelInput(data = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(data, k) && data[k] !== undefined;
  if (has("weight") && !blank(data.weight)) {
    const text = String(data.weight).trim().toLowerCase();
    const kg = parseWeightKg(text);
    if (kg === null) {
      return WEIGHT_RE.test(text) ? "Weight must be more than 0." : "Weight must be written like 500 g or 1.5 kg.";
    }
    if (kg > PARCEL_LIMITS.maxWeightKg) {
      return `Weight looks wrong (more than ${PARCEL_LIMITS.maxWeightKg} kg). Please check the unit (g or kg).`;
    }
  }
  for (const key of ["length", "breadth", "height"]) {
    if (!has(key) || blank(data[key])) continue;
    const n = Number(data[key]);
    if (!(Number.isFinite(n) && n > 0)) return `${SIDE_LABEL[key]} must be more than 0 cm.`;
    if (n > PARCEL_LIMITS.maxSideCm) return `${SIDE_LABEL[key]} looks wrong (more than ${PARCEL_LIMITS.maxSideCm} cm). Please check it.`;
  }
  return null;
}

/** { weight: true } when the weight is unusable, { size: true } when any box side is missing. */
export function parcelProblems(product) {
  return {
    weight: parseWeightKg(product?.weight) === null,
    size: !(validSide(product?.length) && validSide(product?.breadth) && validSide(product?.height)),
  };
}

const FINISHED = new Set(["delivered", "cancelled", "returned"]);

/**
 * Adds order.parcelIssues = [{ name, weight, size }] to open courier orders (items need their
 * product populated with weight / length / breadth / height). Returns the same array.
 */
export function attachParcelIssues(orders) {
  for (const order of orders || []) {
    if (!order || order.fulfillmentType !== "SHIPROCKET" || FINISHED.has(String(order.status || "").toLowerCase())) continue;
    const issues = [];
    for (const item of order.items || []) {
      const product = item?.product;
      if (!product || typeof product !== "object") continue; // not populated
      const p = parcelProblems(product);
      if (p.weight || p.size) issues.push({ name: item.name || product.name || "Product", ...p });
    }
    if (issues.length) order.parcelIssues = issues;
  }
  return orders;
}

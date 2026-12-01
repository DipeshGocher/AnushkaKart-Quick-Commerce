/**
 * Turns one Google geocode result into the fields of a local delivery pincode (pincode, area, city, state).
 * Pure: no Google objects are created here, so it is easy to test.
 *
 * Google does not always know the pincode of a small town or village, so `pincode` can come back empty.
 * The caller must then ask the admin to type it instead of guessing one.
 */
const SIX_DIGITS = /^\d{6}$/;

const component = (components, types) =>
  (components || []).find((c) => types.some((t) => (c.types || []).includes(t)))?.long_name || "";

export function extractPincodeFields(geocodeResult, { mainText = "", description = "" } = {}) {
  const comps = geocodeResult?.address_components || [];
  const formatted = geocodeResult?.formatted_address || description || "";

  let pincode = component(comps, ["postal_code"]).replace(/\s/g, "");
  if (!SIX_DIGITS.test(pincode)) {
    // Google sometimes leaves the pincode out of the components but still prints it in the address text
    const inText = formatted.match(/\b\d{6}\b/) || description.match(/\b\d{6}\b/);
    pincode = inText ? inText[0] : "";
  }

  const city =
    component(comps, ["locality"]) ||
    component(comps, ["administrative_area_level_2"]) ||
    component(comps, ["sublocality_level_1"]) ||
    "";
  const state = component(comps, ["administrative_area_level_1"]);
  const areaName =
    component(comps, ["sublocality_level_1"]) ||
    component(comps, ["sublocality"]) ||
    component(comps, ["neighborhood"]) ||
    mainText ||
    "";

  return {
    pincode: SIX_DIGITS.test(pincode) ? pincode : "",
    areaName,
    city,
    state,
    formattedAddress: formatted,
    pincodeFound: SIX_DIGITS.test(pincode),
  };
}

/** The same pincode already on the list (ignoring the one being edited)? */
export function findExistingPincode(list, pincode, editingId = null) {
  const clean = String(pincode || "").trim();
  if (!clean) return null;
  return (list || []).find((p) => String(p.pincode).trim() === clean && p._id !== editingId) || null;
}

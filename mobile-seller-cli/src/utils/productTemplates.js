/**
 * Product form templates. Every header category has a "product form type" (set by the admin):
 *   standard - the normal form (default)
 *   mobile   - mobile phones: brand from the list, RAM / Storage / Color with prices, key details, New or Refurbished
 *   grocery  - atta, oil, spices...: pack sizes (250 g, 500 g, 1 kg) each with its own MRP, selling price and stock;
 *              not returnable by default
 *
 * A new kind of product (laptop ...) is added by ONE more entry in TEMPLATES (+ the same rule on the server,
 * backend/app/services/product/brandAndFormRules.js).
 * Mirrors the server rules; the server is what really checks.
 */

const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const keyOf = (v) => clean(v).toLowerCase();

export const REFURBISHED_GRADES = [
  { value: "Like New (Superb)", label: "Like New (Superb)", hint: "Looks new, no scratch" },
  { value: "Excellent (Grade A)", label: "Excellent (Grade A)", hint: "Very light marks only" },
  { value: "Good (Grade B)", label: "Good (Grade B)", hint: "Some scratches or small dents" },
  { value: "Fair (Grade C)", label: "Fair (Grade C)", hint: "Clearly used, works fully" },
];

export const TEMPLATES = {
  standard: {
    id: "standard",
    label: "Normal product",
    needsBrandFromList: false,
    hasCondition: false,
    lockedAxes: null,
    requiredSpecs: [],
    specFields: [],
  },
  mobile: {
    id: "mobile",
    label: "Mobile phone",
    needsBrandFromList: true,
    hasCondition: true,
    // the three options of a mobile, in this order (photos change with Color)
    lockedAxes: [
      { name: "RAM", values: [], hasImages: false },
      { name: "Storage", values: [], hasImages: false },
      { name: "Color", values: [], hasImages: true },
    ],
    requiredSpecs: ["Display", "Camera", "Battery"],
    specFields: [
      { key: "Display", label: "Display (screen)", placeholder: "6.7 inch AMOLED, 120 Hz", required: true },
      { key: "Camera", label: "Camera", placeholder: "50 MP + 8 MP rear, 16 MP front", required: true },
      { key: "Battery", label: "Battery", placeholder: "5000 mAh, 67W fast charging", required: true },
      { key: "Processor", label: "Processor", placeholder: "Snapdragon 8 Gen 2", required: false },
      { key: "Operating System", label: "Operating system", placeholder: "Android 14", required: false },
      { key: "Network", label: "Network", placeholder: "5G, 4G VoLTE", required: false },
      { key: "Warranty", label: "Warranty", placeholder: "1 year brand warranty", required: false },
    ],
  },
};

TEMPLATES.grocery = {
  id: "grocery",
  label: "Grocery",
  needsBrandFromList: false,
  hasCondition: false,
  defaultReturnable: false, // food is not taken back; the seller can still switch it on
  // ONE option: the pack size. The customer sees "Selected Quantity: 1 kg" and "(1 kg)" after the product name.
  lockedAxes: [{ name: "Quantity", values: [], hasImages: false }],
  requiredSpecs: [],
  // the key details of a grocery product: all optional. They show in "More Details" on the product page, each with a
  // picture that is chosen from its name (same as the mobile key details).
  specFields: [
    { key: "Type", label: "Type", placeholder: "e.g. Multigrain Flour", kind: "text" },
    { key: "Diet", label: "Veg / Non-veg", kind: "choice", choices: ["Veg", "Non-veg"] },
    { key: "Organic", label: "Organic", kind: "choice", choices: ["Yes", "No"] },
    { key: "Ingredients", label: "Ingredients", placeholder: "e.g. Whole wheat, oats, soya, corn", kind: "text" },
    { key: "Storage Instructions", label: "How to store", placeholder: "e.g. Store in a cool, dry place", kind: "text" },
  ],
  // these three are not "specifications": the product keeps them in its own boxes
  shelfLifeOptions: ["3 Days", "7 Days", "1 Month", "3 Months", "6 Months", "1 Year", "2 Years"],
};

/** The key details a grocery product asks for by name (everything else the seller adds is an extra detail). */
export const GROCERY_FIXED_KEYS = new Set(TEMPLATES.grocery.specFields.map((f) => f.key.toLowerCase()));

export const templateFor = (formType) => TEMPLATES[formType] || TEMPLATES.standard;

/** "mobile" | "grocery" | "standard" for a header category object of the category tree. */
export const formTypeOfHeader = (header) =>
  header?.productFormType === "mobile" ? "mobile" : header?.productFormType === "grocery" ? "grocery" : "standard";

// ------------------------------------------------------------------------------------------ grocery pack sizes

export const PACK_UNITS = [
  { value: "g", label: "g" },
  { value: "kg", label: "kg" },
  { value: "ml", label: "ml" },
  { value: "L", label: "L" },
  { value: "pc", label: "pc" },
  { value: "pack", label: "pack" },
];
const UNIT_WORDS = { g: "g", gm: "g", gram: "g", grams: "g", kg: "kg", kgs: "kg", ml: "ml", l: "L", ltr: "L", litre: "L", liter: "L", pc: "pc", pcs: "pc", piece: "pc", pieces: "pc", pack: "pack", packs: "pack" };

/** Writes a pack size the same way everywhere: (500, "g") -> "500 g". Empty when the number is not valid. */
export function packSizeLabel(amount, unit) {
  const n = Number(amount);
  if (!(n > 0) || !PACK_UNITS.some((u) => u.value === unit)) return "";
  return `${n} ${unit}`;
}

/** "500g" / "1 KG" / "1.5 litre" -> { amount: "1.5", unit: "L" }; null when it is not a pack size. */
export function parsePackSize(value) {
  const m = clean(value).match(/^(\d+(?:\.\d{1,3})?)\s*([a-zA-Z]+)$/);
  if (!m) return null;
  const unit = UNIT_WORDS[m[2].toLowerCase()];
  if (!unit || !(Number(m[1]) > 0)) return null;
  return { amount: String(Number(m[1])), unit };
}

export const getSpec = (specs, name) => {
  const hit = (Array.isArray(specs) ? specs : []).find((s) => keyOf(s?.key) === keyOf(name));
  return hit ? String(hit.value ?? "") : "";
};

/** Sets (or removes, when empty) one key detail in a specifications list. Other details are kept. */
export function setSpec(specs, name, value) {
  const list = Array.isArray(specs) ? [...specs] : [];
  const at = list.findIndex((s) => keyOf(s?.key) === keyOf(name));
  const text = String(value ?? "");
  if (at >= 0) {
    list[at] = { ...list[at], value: text };
  } else if (text !== "") {
    list.push({ key: name, value: text });
  }
  return list;
}

/** The fixed key details first (in the order of the form), then the seller's own details, so the customer sees them in that order. */
export function orderMobileSpecs(specs) {
  const list = Array.isArray(specs) ? specs : [];
  const fixed = TEMPLATES.mobile.specFields.map((f) => keyOf(f.key));
  const used = new Set();
  const first = [];
  fixed.forEach((k) => {
    const at = list.findIndex((s, i) => keyOf(s?.key) === k && !used.has(i));
    if (at >= 0) { used.add(at); first.push(list[at]); }
  });
  return [...first, ...list.filter((_, i) => !used.has(i))];
}

/** The three locked options with the values the seller already chose (kept when the form re-opens). */
export function lockedAxesFor(template, axes) {
  if (!template?.lockedAxes) return axes || [];
  return template.lockedAxes.map((fixed) => {
    const have = (axes || []).find((a) => keyOf(a.name) === keyOf(fixed.name));
    return { ...fixed, values: have ? [...(have.values || [])] : [] };
  });
}

/** Mobile: brand chosen from the list. */
export function checkMobileBrand(form) {
  return form.brandId ? null : "Please choose the brand of this mobile from the list.";
}

/** Mobile: RAM / Storage / Color with a selling price, an actual price (MRP) and stock on every row. */
export function checkMobileVariants(form) {
  const axes = (form.variantOptions || []).map((a) => keyOf(a.name));
  if (!["ram", "storage", "color"].every((n) => axes.includes(n))) return "A mobile needs RAM, Storage and Color. Please add them below.";
  const variants = form.variants || [];
  if (variants.length === 0) return "Please add the RAM, Storage and Color of the mobile, then fill its price.";
  for (let i = 0; i < variants.length; i += 1) {
    const v = variants[i];
    for (const name of ["RAM", "Storage", "Color"]) {
      const at = Object.keys(v.options || {}).find((k) => keyOf(k) === keyOf(name));
      if (!clean(v.options?.[at])) return `Variant ${i + 1}: please choose the ${name}.`;
    }
    const label = clean(v.name) || `Variant ${i + 1}`;
    const mrp = Number(v.price);
    const selling = Number(v.salePrice);
    if (!(mrp > 0)) return `${label}: please enter the actual price (MRP).`;
    if (!(selling > 0)) return `${label}: please enter the selling price.`;
    if (selling > mrp) return `${label}: the selling price can not be more than the actual price (MRP).`;
    const stock = Number(v.stock);
    if (v.stock === "" || v.stock == null || !Number.isInteger(stock) || stock < 0) return `${label}: please enter the stock (0 or more).`;
  }
  return null;
}

/** Mobile: every Color needs at least one photo (the photos are added inside the variant cards; they also make the product pictures). */
export function checkMobilePhotos(form, groupFiles = {}) {
  const colourAxis = (form.variantOptions || []).find((a) => a.hasImages);
  if (!colourAxis) return null;
  const fresh = (name) => {
    const at = Object.keys(groupFiles || {}).find((k) => keyOf(k) === keyOf(name));
    return at ? (groupFiles[at] || []).length : 0;
  };
  for (const colour of colourAxis.values || []) {
    const saved = (form.variants || []).some(
      (v) => keyOf(v.options?.[colourAxis.name]) === keyOf(colour) && (v.images || []).some((u) => typeof u === "string" && u.trim()),
    );
    if (!saved && fresh(colour) === 0) return `Please add at least one photo of the ${colour} phone.`;
  }
  return null;
}

/** Mobile: key details, and for a refurbished phone its condition and warranty. */
export function checkMobileDetails(form) {
  const missing = TEMPLATES.mobile.requiredSpecs.filter((n) => !clean(getSpec(form.specifications, n)));
  if (missing.length) return `Please fill the key details of the mobile: ${missing.join(", ")}.`;
  if (form.conditionType === "refurbished") {
    const d = form.refurbishedDetails || {};
    if (!REFURBISHED_GRADES.some((g) => g.value === d.grade)) return "Please choose the condition of the refurbished mobile.";
    const w = Number(d.warrantyMonths);
    if (d.warrantyMonths === "" || d.warrantyMonths == null || !Number.isInteger(w) || w < 0 || w > 60) return "Please enter the warranty in months (0 to 60).";
    if (d.batteryHealth !== "" && d.batteryHealth != null) {
      const b = Number(d.batteryHealth);
      if (!(b >= 1 && b <= 100)) return "Battery health must be between 1 and 100 percent.";
    }
    if (clean(d.imeiNumber) && !/^\d{15}$/.test(clean(d.imeiNumber))) return "IMEI must be exactly 15 digits (or leave it empty).";
  }
  return null;
}

/** The whole mobile form: the first message the seller must fix, or null. Same rules as the server. */
export const checkMobileForm = (form) => checkMobileBrand(form) || checkMobileVariants(form) || checkMobileDetails(form);

/** "Brand + Model" suggestion for the title, so the seller types only the model. */
export const titleWithBrand = (brandName, model) => [clean(brandName), clean(model)].filter(Boolean).join(" ");

/** Grocery: at least one pack size; every pack has a size, an actual price (MRP), a selling price and stock. Same rules as the server. */
export function checkGroceryVariants(form) {
  const variants = form.variants || [];
  if (variants.length === 0) return "Please add at least one pack size (like 500 g or 1 kg) and fill its price.";
  const seen = new Set();
  for (let i = 0; i < variants.length; i += 1) {
    const v = variants[i];
    const at = Object.keys(v.options || {}).find((k) => keyOf(k) === "quantity");
    const size = clean(at ? v.options[at] : "");
    if (!size) return `Pack ${i + 1}: please enter the pack size (a number and a unit, like 500 g).`;
    if (!parsePackSize(size)) return `"${size}" is not a valid pack size. Write a number and choose a unit.`;
    if (seen.has(keyOf(size))) return `The pack size ${size} is added twice. Please keep one.`;
    seen.add(keyOf(size));
    const label = size;
    const mrp = Number(v.price);
    const selling = Number(v.salePrice);
    if (!(mrp > 0)) return `${label}: please enter the actual price (MRP).`;
    if (!(selling > 0)) return `${label}: please enter the selling price.`;
    if (selling > mrp) return `${label}: the selling price can not be more than the actual price (MRP).`;
    const stock = Number(v.stock);
    if (v.stock === "" || v.stock == null || !Number.isInteger(stock) || stock < 0) return `${label}: please enter the stock (0 or more).`;
  }
  return null;
}

/** Grocery: one common set of photos (at least one) for the whole product. items = [{ id, file?, url? }] */
export function checkGroceryPhotos(items) {
  return Array.isArray(items) && items.length > 0 ? null : "Please add at least one photo of the product.";
}

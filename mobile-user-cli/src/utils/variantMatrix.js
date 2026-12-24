// Copied unchanged from frontend/src/shared/utils/variantMatrix.js (pure JS, no web APIs).
/**
 * Size / Color style variants (Flipkart style) - pure helpers shared by the seller/admin product
 * form and the customer product page. Mirrors backend/app/utils/variantMatrix.js.
 *
 * axes     = [{ name: "Size", values: ["M","L"], hasImages: false }, { name: "Color", values: [...], hasImages: true }]
 * variant  = { name: "L / Red", options: { Size: "L", Color: "Red" }, price, salePrice, stock, sku, images }
 */

export const MAX_OPTIONS = 3;
const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const keyOf = (v) => clean(v).toLowerCase();

/** Ready-made values of the dropdowns (mobile RAM / Storage / Color, Size ...). */
export const OPTION_PRESETS = {
  size: {
    sets: [
      { label: "S – XXL", values: ["S", "M", "L", "XL", "XXL"] },
      { label: "Shoes 6 – 10", values: ["6", "7", "8", "9", "10"] },
      { label: "Waist 28 – 36", values: ["28", "30", "32", "34", "36"] },
    ],
    singles: ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Free Size"],
  },
  color: {
    singles: ["Black", "White", "Red", "Blue", "Green", "Yellow", "Pink", "Grey", "Brown", "Purple", "Orange", "Navy"],
  },
  storage: { singles: ["32 GB", "64 GB", "128 GB", "256 GB", "512 GB", "1 TB"] },
  ram: { singles: ["2 GB", "3 GB", "4 GB", "6 GB", "8 GB", "12 GB", "16 GB"] },
  material: { singles: ["Cotton", "Polyester", "Leather", "Plastic", "Steel", "Wood"] },
};

/** CSS colour for a colour name (null when it is not a plain colour word). */
export const swatchOf = (value) => {
  const v = keyOf(value);
  if (!/^[a-z]+$/.test(v)) return null;
  return v === "grey" ? "gray" : v;
};

/** Suggested option names for the seller form. */
export const SUGGESTED_OPTIONS = ["Size", "Color", "Storage", "RAM", "Material"];

export const isMatrixProduct = (product) =>
  Array.isArray(product?.variantOptions) && product.variantOptions.length > 0;

export const variantLabel = (options, axes) =>
  (axes || []).map((a) => options?.[a.name]).filter(Boolean).join(" / ");

const isColorName = (name) => /^colou?rs?$/i.test(clean(name));

/** Photos change with Color when there is a Color option; the seller can change it. */
export function defaultImageAxis(axes) {
  const idx = (axes || []).findIndex((a) => isColorName(a.name));
  return idx; // -1 = none
}

export function cartesian(axes) {
  let combos = [{}];
  for (const axis of axes) {
    const next = [];
    for (const c of combos) for (const value of axis.values) next.push({ ...c, [axis.name]: value });
    combos = next;
  }
  return combos;
}

const comboKey = (options, axes) => axes.map((a) => keyOf(options?.[a.name])).join("|");

let idCounter = 0;
const newId = () => `v${Date.now().toString(36)}${(idCounter += 1)}`;

/**
 * Builds the variant rows for the given options. Existing rows that are still valid are kept
 * (with their price/stock/photos); rows whose option values were removed are dropped.
 * With addMissing the missing combinations are added (copying price from the first row, stock 0).
 */
export function syncVariants(axes, existing = [], { addMissing = true } = {}) {
  const valid = new Map();
  for (const v of existing) {
    const options = {};
    let ok = true;
    for (const axis of axes) {
      const found = axis.values.find((x) => keyOf(x) === keyOf(v.options?.[axis.name]));
      if (!found) { ok = false; break; }
      options[axis.name] = found;
    }
    if (ok) valid.set(comboKey(options, axes), { ...v, options, name: variantLabel(options, axes) });
  }
  const template = [...valid.values()][0] || {};
  const rows = [...valid.values()];
  if (addMissing) {
    for (const options of cartesian(axes)) {
      const k = comboKey(options, axes);
      if (valid.has(k)) continue;
      rows.push({
        id: newId(),
        name: variantLabel(options, axes),
        options,
        price: template.price ?? "",
        salePrice: template.salePrice ?? "",
        stock: 0,
        sku: "",
        images: [],
      });
    }
  }
  // order the rows like the options list (first option slowest)
  const order = new Map(cartesian(axes).map((o, i) => [comboKey(o, axes), i]));
  return rows.sort((a, b) => (order.get(comboKey(a.options, axes)) ?? 0) - (order.get(comboKey(b.options, axes)) ?? 0));
}

/** Cleans the option list the seller typed (trim, drop blanks / duplicate values). */
export function cleanAxes(axes) {
  return (axes || []).map((a) => {
    const seen = new Set();
    const values = [];
    for (const raw of a.values || []) {
      const val = clean(raw);
      if (!val || seen.has(keyOf(val))) continue;
      seen.add(keyOf(val));
      values.push(val);
    }
    return { name: clean(a.name), values, hasImages: Boolean(a.hasImages) };
  });
}

/**
 * The seller changed the options. Returns the new variant rows:
 *  - same options, a value removed   -> rows with that value are dropped
 *  - same options, a value added     -> its combinations are added (others untouched)
 *  - an option added / removed / renamed -> all combinations are rebuilt (price copied, stock 0)
 */
export function applyAxesChange(oldAxes, newAxes, rows) {
  const oldNames = (oldAxes || []).map((a) => keyOf(a.name)).join("|");
  const newNames = newAxes.map((a) => keyOf(a.name)).join("|");
  if (oldNames !== newNames || !rows.length) {
    const template = rows[0] || {};
    return syncVariants(newAxes, [], { addMissing: true }).map((r) => ({
      ...r,
      price: template.price ?? r.price,
      salePrice: template.salePrice ?? r.salePrice,
    }));
  }
  const kept = syncVariants(newAxes, rows, { addMissing: false });
  const isNew = (axis) => {
    const old = (oldAxes || []).find((o) => keyOf(o.name) === keyOf(axis.name));
    const oldSet = new Set((old?.values || []).map(keyOf));
    return (value) => !oldSet.has(keyOf(value));
  };
  const checks = newAxes.map((a) => ({ name: a.name, isNew: isNew(a) }));
  const have = new Set(kept.map((r) => comboKey(r.options, newAxes)));
  const template = kept[0] || rows[0] || {};
  const extra = [];
  for (const options of cartesian(newAxes)) {
    if (have.has(comboKey(options, newAxes))) continue;
    if (!checks.some((c) => c.isNew(options[c.name]))) continue; // only combinations that use a new value
    extra.push({
      id: newId(), name: variantLabel(options, newAxes), options,
      price: template.price ?? "", salePrice: template.salePrice ?? "", stock: 0, sku: "", images: [],
    });
  }
  return syncVariants(newAxes, [...kept, ...extra], { addMissing: false });
}

/** Returns an error message for the seller form, or null when everything is fine. */
export function validateMatrix(axes, variants) {
  if (!axes.length) return null;
  // a card / row that is not filled completely yet
  for (let i = 0; i < (variants || []).length; i += 1) {
    for (const a of axes) {
      if (clean(a.name) && !clean(variants[i]?.options?.[a.name])) return `Variant ${i + 1}: please choose the ${a.name}.`;
    }
  }
  if (axes.length > MAX_OPTIONS) return `At most ${MAX_OPTIONS} options are allowed.`;
  const names = new Set();
  for (const a of axes) {
    if (!clean(a.name)) return "Every option needs a name (like Size or Color).";
    if (/[.$]/.test(a.name)) return `Option name "${a.name}" cannot contain "." or "$".`;
    if (names.has(keyOf(a.name))) return `Option "${a.name}" is added twice.`;
    names.add(keyOf(a.name));
    if (!a.values.length) return `Option "${a.name}" needs at least one value.`;
  }
  if (!variants.length) return "Add the values of your options so the combinations appear.";
  const seen = new Set();
  for (const v of variants) {
    const stale = axes.some((a) => !a.values.some((x) => keyOf(x) === keyOf(v.options?.[a.name])));
    if (stale) return "The combinations do not match your options. Remove the option and add it again.";
    const label = v.name || variantLabel(v.options, axes);
    const k = comboKey(v.options, axes);
    if (seen.has(k)) return `"${label}" is added twice.`;
    seen.add(k);
    const price = Number(v.price);
    if (!Number.isFinite(price) || price <= 0) return `Enter a price for "${label}".`;
    if (v.salePrice !== "" && v.salePrice != null && Number(v.salePrice) > price) {
      return `Sale price of "${label}" cannot be more than its price.`;
    }
    const stock = Number(v.stock);
    if (v.stock === "" || !Number.isInteger(stock) || stock < 0) return `Enter stock (0 or more) for "${label}".`;
  }
  return null;
}

/** The option that carries the photos, or null. */
export const imageAxisOf = (axes) => (axes || []).find((a) => a.hasImages) || null;

/** Groups variants by the value of the photo option: [{ value, indexes: [rowIndex...] }] */
export function imageGroups(axes, variants) {
  const axis = imageAxisOf(axes);
  if (!axis) return [];
  const map = new Map();
  variants.forEach((v, i) => {
    const value = v.options?.[axis.name];
    if (!map.has(keyOf(value))) map.set(keyOf(value), { value, indexes: [] });
    map.get(keyOf(value)).indexes.push(i);
  });
  return [...map.values()];
}

/**
 * Form data helpers: the photos of each colour are uploaded once, on the first row of the colour
 * (backend copies them to the other rows). groupFiles = { [colourValue]: File[] }.
 * Returns [{ field: "variantImage_<rowIndex>_<n>", file }].
 */
export function groupFilesToFields(axes, variants, groupFiles = {}) {
  const out = [];
  for (const g of imageGroups(axes, variants)) {
    const files = groupFiles[g.value] || [];
    files.forEach((file, n) => out.push({ field: `variantImage_${g.indexes[0]}_${n}`, file }));
  }
  return out;
}

const filesOf = (groupFiles, colour) => {
  const hit = Object.keys(groupFiles || {}).find((k) => keyOf(k) === keyOf(colour));
  return hit === undefined ? [] : groupFiles[hit] || [];
};
const isSavedUrl = (u) => typeof u === "string" && /^https?:/i.test(u);

/**
 * The ONE photo that is shown on the front (home screen / product list) - the seller ticks it.
 * Returns { kind: "saved", url } | { kind: "fresh", colour, n } | null.
 *   1. the new photo the seller just ticked (mainPhoto = { colour, n }),
 *   2. else the saved main image, when it is one of the variant photos,
 *   3. else, when there is no main image yet, the first photo of the first variant that has one
 *      (the same photo the server picks on its own).
 */
export function resolveFrontPhoto({ axes, variants = [], groupFiles = {}, mainImage = "", mainPhoto = null } = {}) {
  const axis = imageAxisOf(axes);
  if (!axis) return null;
  const colourOf = (v) => clean(v?.options?.[axis.name]);
  const saved = new Set();
  for (const v of variants) for (const u of v.images || []) if (isSavedUrl(u)) saved.add(u);

  if (mainPhoto && clean(mainPhoto.colour) !== "") {
    const stillThere = variants.some((v) => keyOf(colourOf(v)) === keyOf(mainPhoto.colour));
    if (stillThere && filesOf(groupFiles, mainPhoto.colour)[mainPhoto.n]) {
      return { kind: "fresh", colour: mainPhoto.colour, n: mainPhoto.n };
    }
  }
  const main = clean(mainImage);
  if (main) return saved.has(main) ? { kind: "saved", url: main } : null;
  for (const v of variants) {
    const url = (v.images || []).find(isSavedUrl);
    if (url) return { kind: "saved", url };
    const c = colourOf(v);
    if (c && filesOf(groupFiles, c).length) return { kind: "fresh", colour: c, n: 0 };
  }
  return null;
}

/** Upload field name of the ticked NEW photo ("variantImage_<row>_<n>"), "" when the front photo is not a new one. */
export function frontPhotoField(args = {}) {
  const front = resolveFrontPhoto(args);
  if (!front || front.kind !== "fresh") return "";
  const group = imageGroups(args.axes, args.variants || []).find((g) => keyOf(g.value) === keyOf(front.colour));
  return group ? `variantImage_${group.indexes[0]}_${front.n}` : "";
}

/** Variant rows as sent to the server (builds the label, keeps only saved photo URLs). */
export function variantsForSubmit(axes, variants) {
  return variants.map((v) => ({
    ...v,
    name: variantLabel(v.options, axes),
    images: (v.images || []).filter((u) => typeof u === "string" && /^https?:/i.test(u)),
  }));
}

// ----------------------------------------------------------------- customer side

const sameValue = (a, b) => keyOf(a) === keyOf(b);

/** Variants that match the chosen values (axes not chosen yet are ignored). */
export function matchingVariants(product, selection = {}) {
  const axes = product?.variantOptions || [];
  return (product?.variants || []).filter((v) =>
    axes.every((a) => selection[a.name] == null || sameValue(v.options?.[a.name], selection[a.name])),
  );
}

/**
 * For every value of one option, can it be bought together with what is chosen in the OTHER options?
 *   exists  = such a combination is sold
 *   inStock = and it has stock
 */
export function optionValueStates(product, axisName, selection = {}) {
  const axis = (product?.variantOptions || []).find((a) => a.name === axisName);
  if (!axis) return [];
  const others = { ...selection };
  delete others[axisName];
  return axis.values.map((value) => {
    const list = matchingVariants(product, { ...others, [axisName]: value });
    return {
      value,
      exists: list.length > 0,
      inStock: list.some((v) => Number(v.stock) > 0),
      selected: sameValue(selection[axisName], value),
    };
  });
}

/**
 * States of the chips of one row, as the customer picker shows them. The photo option (colour) is not
 * counted when judging the OTHER rows: with 6 GB chosen, 256 GB stays normal when 6 GB / 256 GB is sold
 * in any colour (tapping it moves to that colour). Only a really impossible pair, like 6 GB with 64 GB,
 * is "not available". The colour row itself is judged against all the other chosen options.
 */
export function pickerStates(product, axisName, selection = {}) {
  const photoAxis = (product?.variantOptions || []).find((a) => a.hasImages);
  const judged = { ...selection };
  if (photoAxis && photoAxis.name !== axisName) delete judged[photoAxis.name];
  return optionValueStates(product, axisName, judged);
}

export const variantInStock = (v) => Number(v?.stock) > 0;

/** The variant for a full selection, or null. */
export function resolveVariant(product, selection = {}) {
  const axes = product?.variantOptions || [];
  if (!axes.every((a) => selection[a.name] != null)) return null;
  return matchingVariants(product, selection)[0] || null;
}

/**
 * First variant to show: the one whose photo is the front photo (when in stock), else the first one in
 * stock (else the first). So the card / page opens on the colour of the photo the seller chose.
 */
export function defaultVariant(product) {
  const list = product?.variants || [];
  const front = clean(product?.mainImage);
  if (front) {
    const ofFront = list.find((v) => variantInStock(v) && (v.images || []).includes(front));
    if (ofFront) return ofFront;
  }
  return list.find(variantInStock) || list[0] || null;
}

/**
 * The customer taps a value. Keep the other choices when that combination is sold and in stock,
 * otherwise jump to the closest sold combination (same new value, most other choices kept,
 * in stock first) so the customer never lands on "unavailable".
 */
export function pickVariantAfterTap(product, currentSelection, axisName, value) {
  const axes = product?.variantOptions || [];
  const candidates = (product?.variants || []).filter((v) => sameValue(v.options?.[axisName], value));
  if (!candidates.length) return null;
  const score = (v) =>
    axes.reduce((n, a) => (a.name !== axisName && sameValue(v.options?.[a.name], currentSelection?.[a.name]) ? n + 1 : n), 0);
  // prefer in stock, then the one that keeps the most of the customer's other choices
  const inStock = candidates.filter(variantInStock);
  const pool = inStock.length ? inStock : candidates;
  const best = [...pool].sort((a, b) => score(b) - score(a))[0];
  return best;
}

const isPhotoUrl = (u) => typeof u === "string" && u.trim().length > 0 && !u.includes("api-preprod.phonepe.com");

/** The photos of ONE variant only (its own list, else its single image); [] when it has none. */
export function ownVariantPhotos(variant) {
  const list = Array.isArray(variant?.images) ? variant.images : [];
  const own = list.filter(isPhotoUrl);
  if (own.length) return [...new Set(own)];
  return isPhotoUrl(variant?.image) ? [variant.image] : [];
}

/**
 * Photos shown for the selected variant: ONLY its own photos (the photos of other variants never appear in the
 * slider). A variant without photos shows the product's photos (main + gallery).
 */
export function variantPhotos(product, variant) {
  const own = ownVariantPhotos(variant);
  if (own.length) return own;
  const shared = [product?.mainImage || product?.image, ...(Array.isArray(product?.galleryImages) ? product.galleryImages : [])].filter(isPhotoUrl);
  return [...new Set(shared)];
}

/**
 * One photo card per variant (its first photo), like the colour cards of a phone. Tapping a card selects that variant.
 * Variants that share the same first photo give one card. Needs 2 or more different cards, else [].
 * Each card: { image, variant, active } (active = the card of the selected variant).
 */
export function variantPhotoCards(product, selectedVariant) {
  const seen = new Map();
  for (const v of product?.variants || []) {
    const first = ownVariantPhotos(v)[0];
    if (first && !seen.has(first)) seen.set(first, v);
  }
  const selectedFirst = selectedVariant ? ownVariantPhotos(selectedVariant)[0] : "";
  const cards = [...seen].map(([image, variant]) => ({ image, variant, active: image === selectedFirst }));
  return cards.length >= 2 ? cards : [];
}

/**
 * Everything a product form needs at submit time.
 *   formData.useOptions  - the seller chose Size/Color style options
 *   returns { error, optionsJson, variants, files }  (files = [{ field, file }] to append to FormData)
 */
export function matrixSubmitParts(formData, groupFiles = {}) {
  if (!formData.useOptions) {
    // simple variants: make sure no leftover option data is saved
    return {
      error: null,
      optionsJson: "[]",
      variants: (formData.variants || []).map((v) => {
        const rest = { ...v };
        delete rest.options;
        return rest;
      }),
      files: [],
    };
  }
  const axes = cleanAxes(formData.variantOptions);
  const error = axes.length
    ? validateMatrix(axes, formData.variants || [])
    : "Tap an option like Size or Color and add its values, or switch to simple variants.";
  return {
    error,
    optionsJson: JSON.stringify(axes),
    variants: error ? [] : variantsForSubmit(axes, formData.variants),
    files: error ? [] : groupFilesToFields(axes, formData.variants, groupFiles),
  };
}

/** Form state for opening a saved product. */
export const optionsStateFromProduct = (item) => ({
  useOptions: Array.isArray(item?.variantOptions) && item.variantOptions.length > 0,
  variantOptions: Array.isArray(item?.variantOptions) ? item.variantOptions.map((a) => ({ ...a, values: [...(a.values || [])] })) : [],
});

// ----------------------------------------------------------------- phone (Flipkart style) page

const isStorageName = (n) => /^(storage|rom|memory|internal storage|internal memory)$/i.test(clean(n));
const isRamName = (n) => /^ram$/i.test(clean(n));

/** Which options are Color / Storage / RAM. The phone layout is used when RAM or Storage exists. */
export function phoneAxes(product) {
  const axes = product?.variantOptions || [];
  const color = axes.find((a) => isColorName(a.name)) || axes.find((a) => a.hasImages) || null;
  const storage = axes.find((a) => isStorageName(a.name)) || null;
  const ram = axes.find((a) => isRamName(a.name)) || null;
  const used = new Set([color, storage, ram].filter(Boolean));
  const others = axes.filter((a) => !used.has(a));
  return { color, storage, ram, others, isPhone: Boolean(storage || ram) };
}

/** "128 GB" -> 128, "1 TB" -> 1024 (for sorting the variant boxes). */
const sizeNumber = (v) => {
  const m = clean(v).match(/([\d.]+)\s*(tb|gb|mb)?/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const unit = (m[2] || "gb").toLowerCase();
  return unit === "tb" ? n * 1024 : unit === "mb" ? n / 1024 : n;
};

/** Box text of one variant: "128 GB + 6 GB" (Storage + RAM, like Flipkart). */
export function phoneBoxLabel(product, variant) {
  const { storage, ram, others } = phoneAxes(product);
  const o = variant?.options || {};
  return [storage, ram, ...others].filter(Boolean).map((a) => o[a.name]).filter(Boolean).join(" + ");
}

/**
 * The variant boxes of a phone: ONE box per Storage + RAM choice (all of them, side by side), small to big.
 * A box stands for the variant of the chosen colour; when that colour does not sell it, the box
 * stands for another colour that does (in stock first), so tapping it also moves the colour.
 */
export function phoneVariantChoices(product, selection = {}) {
  const { color, storage, ram, others } = phoneAxes(product);
  const keyAxes = [storage, ram, ...others].filter(Boolean);
  const comboKey = (v) => keyAxes.map((a) => keyOf(v.options?.[a.name])).join("|");
  const groups = new Map();
  for (const v of product?.variants || []) {
    const k = comboKey(v);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(v);
  }
  const inColor = (v) => !color || selection[color.name] == null || sameValue(v.options?.[color.name], selection[color.name]);
  const choices = [...groups.entries()].map(([key, list]) => {
    const pick =
      list.find((v) => inColor(v) && Number(v.stock) > 0) ||
      list.find((v) => Number(v.stock) > 0) ||
      list.find(inColor) ||
      list[0];
    return { key, variant: pick, inChosenColor: inColor(pick), inStock: list.some((v) => Number(v.stock) > 0) };
  });
  const num = (v, a) => (a ? sizeNumber(v.options?.[a.name]) : 0);
  return choices.sort((x, y) => num(x.variant, storage) - num(y.variant, storage) || num(x.variant, ram) - num(y.variant, ram));
}

/** Same Storage + RAM choice? (used to find the selected box) */
export function samePhoneChoice(product, a, b) {
  const { storage, ram, others } = phoneAxes(product);
  return [storage, ram, ...others].filter(Boolean).every((x) => sameValue(a?.options?.[x.name], b?.options?.[x.name]));
}

/** "(Matte Silver, 128 GB) (6 GB RAM)" - the chosen variant written after the product name. */
export function phoneTitleSuffix(product, variant) {
  if (!variant) return "";
  const { color, storage, ram, others } = phoneAxes(product);
  const o = variant.options || {};
  const first = [color, storage, ...others].filter(Boolean).map((a) => o[a.name]).filter(Boolean);
  const ramValue = ram ? clean(o[ram.name]) : "";
  const parts = [];
  if (first.length) parts.push(`(${first.join(", ")})`);
  if (ramValue) parts.push(/ram/i.test(ramValue) ? `(${ramValue})` : `(${ramValue} RAM)`);
  return parts.join(" ");
}

/** Selling price, list price and discount % of a variant. */
export function variantPriceInfo(variant) {
  const price = Number(variant?.price) || 0;
  const sale = Number(variant?.salePrice) || 0;
  const selling = sale > 0 && sale < price ? sale : price;
  const mrp = price;
  const percent = mrp > selling && mrp > 0 ? Math.round(((mrp - selling) / mrp) * 100) : 0;
  return { selling, mrp, percent, hasDiscount: percent > 0 };
}

// ----------------------------------------------------------------- product card (home / lists)

/**
 * The variant a product card stands for. It is the same one the product page opens on
 * (Size/Color products: the first one in stock; other products: the first variant), so the price
 * on the card and the price after the tap are always the same.
 */
export function cardVariant(product) {
  const list = product?.variants || [];
  if (!list.length) return null;
  return isMatrixProduct(product) ? defaultVariant(product) : list[0];
}

/**
 * What a product comes in, for the product list rows: { variants: ["64 GB + 4 GB", "128 GB + 6 GB"], colors: ["Black", "Red"] }.
 * "variants" = every different choice except the colour (a phone: Storage + RAM, small to big; grocery: the pack sizes);
 * "colors" = the colours (the option named Color, or the option that carries the photos). Empty lists when there is nothing to tell.
 */
export function cardVariantSummary(product) {
  const list = product?.variants || [];
  const none = { variants: [], colors: [] };
  if (!list.length) return none;
  const distinct = (values) => {
    const seen = new Set();
    return values.map(clean).filter((x) => x && !seen.has(keyOf(x)) && seen.add(keyOf(x)));
  };
  if (!isMatrixProduct(product)) {
    return { variants: distinct(list.map((v) => v.name)).length > 1 ? distinct(list.map((v) => v.name)) : [], colors: [] };
  }
  const phone = phoneAxes(product);
  const axes = product.variantOptions;
  const colorAxis = phone.color || axes.find((a) => isColorName(a.name)) || axes.find((a) => a.hasImages) || null;
  const keyAxes = phone.isPhone ? [phone.storage, phone.ram, ...phone.others].filter(Boolean) : axes.filter((a) => a !== colorAxis);
  const combos = new Map();
  for (const v of list) {
    const parts = keyAxes.map((a) => clean(v.options?.[a.name])).filter(Boolean);
    if (!parts.length) continue;
    const k = parts.map(keyOf).join("|");
    if (!combos.has(k)) combos.set(k, { parts, v });
  }
  let rows = [...combos.values()];
  if (phone.isPhone) {
    const n = (r, a) => (a ? sizeNumber(r.v.options?.[a.name]) : 0);
    rows = rows.sort((x, y) => n(x, phone.storage) - n(y, phone.storage) || n(x, phone.ram) - n(y, phone.ram));
  }
  const joiner = phone.isPhone ? " + " : " / ";
  const colors = colorAxis ? distinct(list.map((v) => v.options?.[colorAxis.name])) : [];
  return { variants: rows.length > 1 ? rows.map((r) => r.parts.join(joiner)) : [], colors };
}

/** "a, b, c" with at most `max` names, then "+2 more". */
export const shortList = (items, max = 4) => (items.length > max ? `${items.slice(0, max).join(", ")} +${items.length - max} more` : items.join(", "));

/** Short variant text under the title on a card: "128 GB + 6 GB" for phones, "L / Red" for the rest. "" = none. */
export function cardVariantLabel(product) {
  const v = cardVariant(product);
  if (!v) return "";
  if (isMatrixProduct(product)) {
    if (phoneAxes(product).isPhone) return phoneBoxLabel(product, v);
    return clean(v.name) || variantLabel(v.options, product.variantOptions);
  }
  return clean(v.name);
}

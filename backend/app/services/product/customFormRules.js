/**
 * Custom "Add Product" form of a header category, built by the admin in the Form Builder (no code needed).
 *
 *   customForm = {
 *     fields:         [{ label, type: "text" | "dropdown" | "yesno", options: [], required }]   -> page 2 (Product details)
 *     variantOptions: [{ name, values: [], hasImages }]                                         -> page 3 (Variants)
 *   }
 *
 * The seller's answers of page 2 are saved in the product's `specifications` (key = field label), so the customer
 * sees them in "More Details" like the mobile key details. The variant options are the option titles (RAM, Size...)
 * of page 3; `values` are only suggestions, the seller may type his own. One option may carry the photos (like Color).
 */
import { ProductRuleError } from "./productRules.js";

export const CUSTOM_FIELD_TYPES = ["text", "dropdown", "yesno"];
export const YES_NO = ["Yes", "No"];
export const MAX_CUSTOM_FIELDS = 20;
export const MAX_CUSTOM_OPTIONS = 3;
export const MAX_OPTION_VALUES = 40;
const MAX_LABEL = 40;
const MAX_VALUE = 40;

const text = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const key = (v) => text(v).toLowerCase();
const num = (v) => (v === "" || v == null ? NaN : Number(v));
const asList = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : []);

/** Distinct, trimmed, non-empty texts (first spelling wins), each cut to `max` characters. */
function uniqueTexts(list, max, limit) {
  const seen = new Set();
  const out = [];
  for (const raw of asList(list)) {
    const t = text(raw).slice(0, max);
    if (!t || seen.has(key(t))) continue;
    seen.add(key(t));
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Makes a safe customForm out of what the admin sent. Throws ProductRuleError with a plain sentence when the form
 * can not be used (nothing is saved then).
 */
export function cleanCustomForm(input) {
  let raw = input;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (!raw || typeof raw !== "object") throw new ProductRuleError("The form is empty. Please add the details and the variant options.");

  const rawFields = Array.isArray(raw.fields) ? raw.fields : [];
  if (rawFields.length > MAX_CUSTOM_FIELDS) throw new ProductRuleError(`A form can have at most ${MAX_CUSTOM_FIELDS} detail fields.`);
  const fields = [];
  const labels = new Set();
  rawFields.forEach((f, i) => {
    const label = text(f?.label).slice(0, MAX_LABEL);
    if (!label) throw new ProductRuleError(`Detail field ${i + 1} has no name. Please write its name or remove it.`);
    if (labels.has(key(label))) throw new ProductRuleError(`The field name "${label}" is used twice. Every field needs its own name.`);
    labels.add(key(label));
    const type = CUSTOM_FIELD_TYPES.includes(f?.type) ? f.type : "text";
    const options = type === "dropdown" ? uniqueTexts(f?.options, MAX_VALUE, MAX_OPTION_VALUES) : [];
    if (type === "dropdown" && options.length < 2) throw new ProductRuleError(`"${label}" is a dropdown. Please give at least 2 choices (like Small, Large).`);
    fields.push({ label, type, options, required: f?.required === true || f?.required === "true" });
  });

  const rawAxes = Array.isArray(raw.variantOptions) ? raw.variantOptions : [];
  if (rawAxes.length === 0) throw new ProductRuleError("Please add at least one variant option (like Size, RAM or Color).");
  if (rawAxes.length > MAX_CUSTOM_OPTIONS) throw new ProductRuleError(`A form can have at most ${MAX_CUSTOM_OPTIONS} variant options.`);
  const variantOptions = [];
  const names = new Set();
  rawAxes.forEach((a, i) => {
    const name = text(a?.name).slice(0, MAX_LABEL);
    if (!name) throw new ProductRuleError(`Variant option ${i + 1} has no title. Please write its title or remove it.`);
    if (names.has(key(name))) throw new ProductRuleError(`The variant option "${name}" is used twice.`);
    names.add(key(name));
    variantOptions.push({
      name,
      values: uniqueTexts(a?.values, MAX_VALUE, MAX_OPTION_VALUES),
      hasImages: a?.hasImages === true || a?.hasImages === "true",
    });
  });
  if (variantOptions.filter((a) => a.hasImages).length > 1) {
    throw new ProductRuleError("Only one variant option can have its own photos (like Color). Please keep the photos on one option.");
  }

  // the admin's own name for the form ("Laptop", "Mobile accessories"); forms saved before it have none
  return { title: text(raw.title).slice(0, MAX_LABEL), fields, variantOptions };
}

/** A customForm that can really be used by a seller. */
export const isUsableCustomForm = (form) =>
  Boolean(form) && Array.isArray(form.variantOptions) && form.variantOptions.length > 0;

/** What the form allows for one field value; returns an error sentence, or "" when fine (empty is checked by the caller). */
function fieldValueError(field, value) {
  if (field.type === "yesno" && !YES_NO.some((y) => key(y) === key(value))) return `"${field.label}": please choose Yes or No.`;
  if (field.type === "dropdown" && !field.options.some((o) => key(o) === key(value))) return `"${field.label}": please choose one of the listed values.`;
  return "";
}

const specOf = (specs, label) => {
  const hit = (Array.isArray(specs) ? specs : []).find((s) => key(s?.key) === key(label));
  return text(hit?.value);
};

/**
 * Throws ProductRuleError when a product of a custom-form header is not complete.
 * `product` = the final data: { variantOptions, variants, specifications }
 */
export function checkCustomProduct(product, form) {
  const axes = Array.isArray(product.variantOptions) ? product.variantOptions : [];
  const wanted = form.variantOptions.map((a) => a.name);
  const have = axes.map((a) => key(a?.name));
  const missing = wanted.filter((n) => !have.includes(key(n)));
  const extra = have.filter((n) => !wanted.some((w) => key(w) === n));
  if (missing.length > 0 || extra.length > 0) {
    throw new ProductRuleError(`This category sells with the variant options: ${wanted.join(", ")}. Please fill exactly these in the Variants step.`);
  }
  const photoAxis = form.variantOptions.find((a) => a.hasImages);
  if (photoAxis) {
    const sent = axes.find((a) => key(a?.name) === key(photoAxis.name));
    if (!sent?.hasImages) throw new ProductRuleError(`Photos belong to the option "${photoAxis.name}". Please add the photos for each ${photoAxis.name}.`);
  }

  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length === 0) throw new ProductRuleError(`Please add at least one variant (${wanted.join(", ")} with its price).`);
  variants.forEach((v, i) => {
    const label = text(v?.name) || `Variant ${i + 1}`;
    for (const axis of wanted) {
      const hit = Object.keys(v?.options || {}).find((k) => key(k) === key(axis));
      if (!hit || !text(v.options[hit])) throw new ProductRuleError(`${label}: please choose the ${axis}.`);
    }
    const mrp = num(v.price);
    const selling = num(v.salePrice);
    if (!(mrp > 0)) throw new ProductRuleError(`${label}: the actual price (MRP) must be more than ₹0.`);
    if (!(selling > 0)) throw new ProductRuleError(`${label}: the selling price must be more than ₹0.`);
    if (selling > mrp) throw new ProductRuleError(`${label}: the selling price can not be more than the actual price (MRP).`);
    const stock = num(v.stock);
    if (!(stock >= 0) || !Number.isInteger(stock)) throw new ProductRuleError(`${label}: stock must be a whole number (0 or more).`);
  });

  for (const field of form.fields) {
    const value = specOf(product.specifications, field.label);
    if (!value) {
      if (field.required) throw new ProductRuleError(`Please fill "${field.label}".`);
      continue;
    }
    const bad = fieldValueError(field, value);
    if (bad) throw new ProductRuleError(bad);
  }
}

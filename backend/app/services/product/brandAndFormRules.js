/**
 * Brand and "mobile form" rules of a product, checked on the SERVER (the form only helps the seller).
 *
 *  Brand   - the seller picks a brand of the Brand master, and only one that the admin made for this header
 *            category. A mobile product MUST have one. Other headers: a brand from the list when the admin made
 *            some, else any text (optional). The product keeps `brand` (name) next to `brandId`.
 *  Grocery - a header with productFormType "grocery" sells by pack size: ONE option "Quantity" (250 g, 500 g, 1 kg ...),
 *            and every pack has its own actual price (MRP), selling price and stock. Not returnable unless the seller says so.
 *  Mobile  - a header with productFormType "mobile" needs: RAM + Storage + Colour on every variant, a selling price
 *            and an actual price (MRP) on every variant, the key specifications (display, camera, battery) and, for a
 *            refurbished phone, the grade and the warranty.
 */
import mongoose from "mongoose";
import Brand from "../../models/brand.js";
import Category from "../../models/category.js";
import { ProductRuleError } from "./productRules.js";
import { isUsableCustomForm } from "./customFormRules.js";

export const MOBILE_AXES = ["RAM", "Storage", "Color"];
export const MOBILE_REQUIRED_SPECS = ["Display", "Camera", "Battery"];
export const REFURBISHED_GRADES = ["Like New (Superb)", "Excellent (Grade A)", "Good (Grade B)", "Fair (Grade C)"];
export const MAX_WARRANTY_MONTHS = 60;

const text = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const key = (v) => text(v).toLowerCase();
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const num = (v) => (v === "" || v == null ? NaN : Number(v));

/** { formType: "mobile" | "grocery" | "custom" | "standard", customForm } for this header category */
export async function headerFormOf(headerId) {
  if (!isId(headerId)) return { formType: "standard", customForm: null };
  const header = await Category.findById(headerId).select("productFormType type customForm").lean();
  if (header?.type !== "header") return { formType: "standard", customForm: null };
  if (header.productFormType === "mobile" || header.productFormType === "grocery") return { formType: header.productFormType, customForm: null };
  // a custom form only counts when it was really saved (an empty one would let every product through)
  if (header.productFormType === "custom" && isUsableCustomForm(header.customForm)) return { formType: "custom", customForm: header.customForm };
  return { formType: "standard", customForm: null };
}

/** "mobile" | "grocery" | "custom" | "standard" for this header category */
export async function headerFormTypeOf(headerId) {
  return (await headerFormOf(headerId)).formType;
}

/* ------------------------------------------------------------------------------------------------ brand */

/**
 * Sets productData.brandId / productData.brand from what was sent.
 *   create: current = null.  update: current = the saved product (plain object).
 * Throws ProductRuleError when the brand is not allowed.
 */
export async function applyBrandRules(productData, { headerId, formType, current = null }) {
  const brandIdSent = productData.brandId !== undefined;
  const typed = text(productData.brand);
  const headerChanged = Boolean(current) && headerId && String(current.headerId || "") !== String(headerId);

  if (brandIdSent) {
    const raw = String(productData.brandId == null ? "" : productData.brandId).trim();
    if (raw && raw !== "null" && raw !== "undefined") {
      if (!isId(raw)) throw new ProductRuleError("The selected brand is not valid. Please choose it again.");
      const brand = await Brand.findById(raw).lean();
      if (!brand) throw new ProductRuleError("The selected brand was not found. Please choose it again.");
      const unchanged = Boolean(current) && String(current.brandId || "") === String(brand._id);
      if (!unchanged || headerChanged) {
        if (brand.status !== "active") throw new ProductRuleError(`The brand "${brand.name}" is switched off. Please choose another brand.`);
        if (headerId && !(brand.headerIds || []).some((h) => String(h) === String(headerId))) {
          throw new ProductRuleError(`The brand "${brand.name}" is not available for this category. Please choose another brand.`);
        }
      }
      productData.brandId = brand._id;
      productData.brand = brand.name;
      return;
    }
    // an empty brand: only a free-text brand is possible, and not for a mobile
    if (formType === "mobile") throw new ProductRuleError("Please choose the brand of this mobile from the list.");
    productData.brandId = null;
    productData.brand = typed;
    return;
  }

  // brandId was not sent
  if (!current) {
    if (formType === "mobile") throw new ProductRuleError("Please choose the brand of this mobile from the list.");
    productData.brandId = null;
    return;
  }
  if (current.brandId) {
    // an old form sending only the brand text must not break the link with the master
    if (productData.brand !== undefined) productData.brand = current.brand;
  } else if (formType === "mobile" && headerChanged) {
    throw new ProductRuleError("Please choose the brand of this mobile from the list.");
  }
}

/* ------------------------------------------------------------------------------------------------ grocery */

export const GROCERY_AXIS = "Quantity";
// the unit of a pack size, as the form writes it ("500 g", "1 kg", "250 ml", "1 L", "6 pc", "2 pack")
export const GROCERY_UNITS = ["g", "kg", "ml", "L", "pc", "pack"];
const UNIT_WORDS = { g: "g", gm: "g", gram: "g", grams: "g", kg: "kg", kgs: "kg", ml: "ml", l: "L", ltr: "L", litre: "L", liter: "L", pc: "pc", pcs: "pc", piece: "pc", pieces: "pc", pack: "pack", packs: "pack" };

/** "500g" / "1 KG" / "1.5 litre" -> { amount: 1.5, unit: "L", label: "1.5 L" }, or null when it is not a pack size. */
export function parsePackSize(value) {
  const m = text(value).match(/^(\d+(?:\.\d{1,3})?)\s*([a-zA-Z]+)$/);
  if (!m) return null;
  const unit = UNIT_WORDS[m[2].toLowerCase()];
  const amount = Number(m[1]);
  if (!unit || !(amount > 0)) return null;
  return { amount, unit, label: `${amount} ${unit}` };
}

/**
 * Throws ProductRuleError when a product of a grocery header is not complete.
 * `product` = the final data: { variantOptions, variants }. The pack sizes are the values of the option "Quantity".
 */
export function checkGroceryProduct(product) {
  const axes = Array.isArray(product.variantOptions) ? product.variantOptions : [];
  if (axes.length !== 1 || key(axes[0]?.name) !== key(GROCERY_AXIS)) {
    throw new ProductRuleError("A grocery product is sold by pack size. Please add the pack sizes (like 500 g, 1 kg) in the Pack sizes step.");
  }
  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length === 0) throw new ProductRuleError("Please add at least one pack size with its price and stock.");

  variants.forEach((v, i) => {
    const hit = Object.keys(v?.options || {}).find((k) => key(k) === key(GROCERY_AXIS));
    const size = text(hit ? v.options[hit] : "");
    const label = size || `Pack ${i + 1}`;
    if (!size) throw new ProductRuleError(`Pack ${i + 1}: please enter the pack size (like 500 g or 1 kg).`);
    if (!parsePackSize(size)) {
      throw new ProductRuleError(`"${size}" is not a valid pack size. Write a number and a unit (${GROCERY_UNITS.join(", ")}), like 500 g or 1 kg.`);
    }
    const mrp = num(v.price);
    const selling = num(v.salePrice);
    if (!(mrp > 0)) throw new ProductRuleError(`${label}: the actual price (MRP) must be more than ₹0.`);
    if (!(selling > 0)) throw new ProductRuleError(`${label}: the selling price must be more than ₹0.`);
    if (selling > mrp) throw new ProductRuleError(`${label}: the selling price can not be more than the actual price (MRP).`);
    const stock = num(v.stock);
    if (!(stock >= 0) || !Number.isInteger(stock)) throw new ProductRuleError(`${label}: stock must be a whole number (0 or more).`);
  });
}

/* ------------------------------------------------------------------------------------------------ mobile */

const specValue = (specs, name) => {
  const wanted = key(name);
  const hit = (Array.isArray(specs) ? specs : []).find((s) => key(s?.key) === wanted);
  return text(hit?.value);
};

/**
 * Throws ProductRuleError when a product of a mobile header is not complete.
 * `product` = the final data: { variantOptions, variants, specifications, conditionType, refurbishedDetails }
 * (variants as built by the variant matrix: each has options { RAM, Storage, Color }).
 */
export function checkMobileProduct(product) {
  const axes = (Array.isArray(product.variantOptions) ? product.variantOptions : []).map((o) => key(o?.name));
  const missingAxes = MOBILE_AXES.filter((a) => !axes.includes(key(a)));
  if (missingAxes.length > 0) {
    throw new ProductRuleError("A mobile needs RAM, Storage and Color. Please pick them in the Variants step.");
  }

  const variants = Array.isArray(product.variants) ? product.variants : [];
  if (variants.length === 0) throw new ProductRuleError("Please add at least one variant (RAM, Storage, Color with its price).");

  variants.forEach((v, i) => {
    const label = text(v?.name) || `Variant ${i + 1}`;
    for (const axis of MOBILE_AXES) {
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

  const missingSpecs = MOBILE_REQUIRED_SPECS.filter((name) => !specValue(product.specifications, name));
  if (missingSpecs.length > 0) {
    throw new ProductRuleError(`Please fill the key details of the mobile: ${missingSpecs.join(", ")}.`);
  }

  if (product.conditionType === "refurbished") {
    const d = product.refurbishedDetails || {};
    if (!REFURBISHED_GRADES.includes(text(d.grade))) {
      throw new ProductRuleError("A refurbished mobile needs its condition (Like New, Excellent, Good or Fair).");
    }
    const warranty = num(d.warrantyMonths);
    if (!(warranty >= 0) || !Number.isInteger(warranty) || warranty > MAX_WARRANTY_MONTHS) {
      throw new ProductRuleError(`Please enter the warranty in months (0 to ${MAX_WARRANTY_MONTHS}) for this refurbished mobile.`);
    }
    if (d.batteryHealth !== undefined && d.batteryHealth !== null && d.batteryHealth !== "") {
      const b = num(d.batteryHealth);
      if (!(b >= 1 && b <= 100)) throw new ProductRuleError("Battery health must be between 1 and 100 percent.");
    }
    if (text(d.imeiNumber) && !/^\d{15}$/.test(text(d.imeiNumber))) {
      throw new ProductRuleError("IMEI must be exactly 15 digits (or leave it empty).");
    }
  }
}

/** A new mobile carries no refurbished details; a refurbished one keeps clean numbers. */
export function cleanRefurbishedDetails(productData) {
  if (productData.conditionType === "new") {
    productData.refurbishedDetails = {};
    return;
  }
  const d = productData.refurbishedDetails;
  if (productData.conditionType !== "refurbished" || !d || typeof d !== "object") return;
  const out = { grade: text(d.grade) };
  if (num(d.warrantyMonths) >= 0) out.warrantyMonths = Number(d.warrantyMonths);
  if (d.batteryHealth !== "" && d.batteryHealth != null && Number.isFinite(Number(d.batteryHealth))) out.batteryHealth = Number(d.batteryHealth);
  if (text(d.imeiNumber)) out.imeiNumber = text(d.imeiNumber);
  productData.refurbishedDetails = out;
}

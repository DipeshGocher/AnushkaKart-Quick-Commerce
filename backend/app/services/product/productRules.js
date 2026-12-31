/**
 * Rules for adding / editing a product, checked on the SERVER (the form is only a help: anyone can call the API).
 *   - the category must be a real, active one and the header must be its real parent (commission is read from the header)
 *   - a seller cannot make his own product Top Deal / Featured (admin only)
 *   - price more than 0, stock 0 or more, sale price not above the price
 *   - slug is unique for the whole shop (a number is added when the name is taken); SKU is unique inside one seller
 *   - at least one photo (main, gallery or a variant photo) to be public
 */
import mongoose from "mongoose";
import Product from "../../models/product.js";
import Category from "../../models/category.js";
import { slugify } from "../../utils/slugify.js";
import { computeDraftReasons, hasPhoto, publishBlockedMessage } from "../../utils/draftCheck.js";

export class ProductRuleError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ProductRuleError";
    this.status = status;
  }
}

export const PHOTO_MANDATORY_MESSAGE =
  "Photo is mandatory. Please add at least one photo (main photo, gallery photo or a variant photo) before making this product public.";

export const DRAFT_NO_PHOTO_MESSAGE =
  "Saved as a draft because it has no photo. Photo is mandatory to make a product public: add at least one photo, then set the status to Active.";

/** The message when a new product is saved as a draft (reasons: "photo" and / or "parcel"). */
export function draftSavedMessage(reasons = [], { uploadFailed = false } = {}) {
  const photo = reasons.includes("photo");
  const parcel = reasons.includes("parcel");
  if (photo && parcel) {
    return "Saved as a draft because it has no photo and no parcel weight / box size. Both are mandatory to make a product public: add them, then set the status to Active.";
  }
  if (parcel) {
    return "Saved as a draft because the parcel weight and box size are missing. They are mandatory to make a product public (the courier needs them): fill them, then set the status to Active.";
  }
  if (uploadFailed) {
    return "The photo could not be uploaded, so the product was saved as a draft. Photo is mandatory to make it public: add a photo again, then set the status to Active.";
  }
  return DRAFT_NO_PHOTO_MESSAGE;
}

/* ---------------------------------------------------------------------------------------------- fields */

const NEVER_FROM_CLIENT = ["draftReasons", "isDeleted", "hiddenByAdmin", "hiddenByAdminAt"];
const ADMIN_ONLY = ["isTopDeal", "isFeatured", "isMonthlyKit"];

/** Removes what the client may not decide: the server fills these. Admin may set Top Deal / Featured. */
export function stripProtectedFields(payload, role) {
  delete payload.announcePending; // server bookkeeping: a client could otherwise re-send "new product" messages
  for (const f of NEVER_FROM_CLIENT) delete payload[f];
  if (String(role || "").toLowerCase() !== "admin") {
    for (const f of ADMIN_ONLY) delete payload[f];
  }
}

/** status must be "active" or "inactive" (draft). Throws a clear message otherwise. */
export function normalizeStatus(payload) {
  if (payload.status === undefined) return;
  const s = String(payload.status).trim().toLowerCase();
  if (s !== "active" && s !== "inactive") {
    throw new ProductRuleError("Status must be Active or Draft.");
  }
  payload.status = s;
}

/* ---------------------------------------------------------------------------------------------- numbers */

const blank = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
const num = (v) => (blank(v) ? NaN : Number(v));
const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function checkOnePrice({ label, price, salePrice, stock }, { priceKey, saleKey, stockKey, effectivePrice }) {
  const who = label ? `${label}: ` : "";
  if (priceKey) {
    const p = num(price);
    if (!(Number.isFinite(p) && p > 0)) return `${who}Price must be more than ₹0.`;
  }
  if (stockKey) {
    const s = num(stock);
    if (!(Number.isInteger(s) && s >= 0)) return `${who}Stock must be a whole number, 0 or more.`;
  }
  if (saleKey && !blank(salePrice)) {
    const sp = num(salePrice);
    if (!(Number.isFinite(sp) && sp >= 0)) return `${who}Sale price must be 0 or more (leave it empty or 0 for no discount).`;
    if (sp > 0 && Number.isFinite(effectivePrice) && sp > effectivePrice) {
      return `${who}Sale price cannot be more than the price (${rupees(effectivePrice)}).`;
    }
  }
  return null;
}

/**
 * Checks price / sale price / stock of the product and of its flat variants.
 *   create: price is required; update: only the fields that are sent are checked (current = the saved product).
 * Returns a message, or null when all is fine.
 */
export function validatePricing(data, { current = null } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(data, k) && data[k] !== undefined;
  const priceSent = has("price");
  if (!current && !priceSent) return "Price must be more than ₹0.";

  const effectivePrice = priceSent ? num(data.price) : Number(current?.price);
  const top = checkOnePrice(
    { price: data.price, salePrice: data.salePrice, stock: data.stock },
    { priceKey: priceSent, saleKey: has("salePrice"), stockKey: has("stock"), effectivePrice },
  );
  if (top) return top;

  if (Array.isArray(data.variants)) {
    for (let i = 0; i < data.variants.length; i += 1) {
      const v = data.variants[i] || {};
      const label = String(v.name || "").trim() || `Variant ${i + 1}`;
      const p = num(v.price);
      const msg = checkOnePrice(
        { label, price: v.price, salePrice: v.salePrice, stock: v.stock },
        { priceKey: true, saleKey: true, stockKey: true, effectivePrice: p },
      );
      if (msg) return msg;
    }
  }
  return null;
}

/** Numbers written as text ("100") become numbers before saving. Call after validatePricing. */
export function coercePricing(data) {
  for (const k of ["price", "salePrice", "stock"]) {
    if (data[k] !== undefined && !blank(data[k])) data[k] = Number(data[k]);
    else if (k === "salePrice" && data[k] !== undefined) data[k] = 0;
  }
  if (Array.isArray(data.variants)) {
    data.variants = data.variants.map((v) => ({
      ...v,
      price: blank(v.price) ? v.price : Number(v.price),
      salePrice: blank(v.salePrice) ? 0 : Number(v.salePrice),
      stock: blank(v.stock) ? v.stock : Number(v.stock),
    }));
  }
}

/* ---------------------------------------------------------------------------------------------- categories */

const idOf = (v) => (v && mongoose.Types.ObjectId.isValid(String(v)) ? new mongoose.Types.ObjectId(String(v)) : null);

/**
 * { headerId, categoryId, subcategoryId } as sent -> the real ones, or a message.
 * The header is always the real parent of the category (a different header sent by the client is refused).
 */
export async function resolveProductCategories({ headerId, categoryId, subcategoryId }) {
  const sub = idOf(subcategoryId);
  let cat = idOf(categoryId);
  const hdr = idOf(headerId);
  if (!cat && !sub) return { ok: false, message: "Please select a category for this product." };

  let subDoc = null;
  if (sub) {
    subDoc = await Category.findById(sub).select("name type parentId status").lean();
    if (!subDoc || subDoc.type !== "subcategory") return { ok: false, message: "The selected sub-category was not found. Please choose it again." };
    if (subDoc.status === "inactive") return { ok: false, message: `The sub-category "${subDoc.name}" is switched off. Please choose another one.` };
    if (cat && String(subDoc.parentId) !== String(cat)) return { ok: false, message: "The sub-category does not belong to the selected category." };
    cat = subDoc.parentId;
  }

  const catDoc = await Category.findById(cat).select("name type parentId status").lean();
  if (!catDoc || catDoc.type !== "category") return { ok: false, message: "The selected category was not found. Please choose it again." };
  if (catDoc.status === "inactive") return { ok: false, message: `The category "${catDoc.name}" is switched off. Please choose another one.` };

  const hdrDoc = await Category.findById(catDoc.parentId).select("name slug type status").lean();
  if (!hdrDoc || hdrDoc.type !== "header" || String(hdrDoc.slug || "").toLowerCase() === "all") {
    return { ok: false, message: "The selected category has no valid header. Please choose another category." };
  }
  if (hdrDoc.status === "inactive") return { ok: false, message: `The header "${hdrDoc.name}" is switched off. Please choose another category.` };
  if (hdr && String(hdr) !== String(hdrDoc._id)) return { ok: false, message: "The category does not belong to the selected header." };

  return { ok: true, headerId: hdrDoc._id, categoryId: catDoc._id, subcategoryId: subDoc ? subDoc._id : null };
}

/* ---------------------------------------------------------------------------------------------- slug and SKU */

const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A slug nobody else has: "amul-butter", then "amul-butter-2", "amul-butter-3"... (excludeId = the product being edited) */
export async function uniqueSlug(source, excludeId = null) {
  const root = slugify(source) || "product";
  const query = { slug: new RegExp(`^${escapeRegExp(root)}(-\\d+)?$`) };
  if (excludeId) query._id = { $ne: excludeId };
  const used = new Set((await Product.find(query).select("slug").lean()).map((d) => d.slug));
  if (!used.has(root)) return root;
  for (let n = 2; n < 10000; n += 1) {
    if (!used.has(`${root}-${n}`)) return `${root}-${n}`;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export const skuPrefix = (name) =>
  String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "item";

const AUTO_SKU = /^([a-z0-9]{1,5})-(\d{3,})$/i;

/**
 * The SKU to save for this seller.
 *   typed SKU, free for this seller            -> kept
 *   typed SKU he already uses on another item   -> clear error (his own mistake)
 *   empty, or one of the automatic ones (maggi-001) that is already taken -> the next free automatic one (maggi-002)
 */
export async function resolveSellerSku({ sellerId, sku, name, excludeId = null }) {
  const given = String(sku || "").trim();
  const mine = { sellerId };
  if (excludeId) mine._id = { $ne: excludeId };

  if (given && !(await Product.exists({ ...mine, sku: given }))) return given;

  const auto = given.match(AUTO_SKU);
  if (given && !auto) {
    throw new ProductRuleError(`You already have a product with the SKU "${given}". Please use a different SKU.`);
  }
  const prefix = (auto ? auto[1] : skuPrefix(name)).toLowerCase();
  const rows = await Product.find({ ...mine, sku: new RegExp(`^${escapeRegExp(prefix)}-\\d+$`, "i") }).select("sku").lean();
  const taken = new Set(rows.map((r) => String(r.sku).toLowerCase()));
  for (let n = 1; n < 100000; n += 1) {
    const candidate = `${prefix}-${String(n).padStart(3, "0")}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

/* ---------------------------------------------------------------------------------------------- photo */

export { hasPhoto };

/**
 * What is missing for a save that makes (or keeps) the product public: "photo" and / or "parcel".
 * A live product that was ALREADY missing something is left alone for that thing (old products stay editable);
 * a draft going public, or a live product losing its photo / parcel size, is stopped.
 */
export function publishBlockReasons({ after, afterStatus, before }) {
  if (afterStatus !== "active") return [];
  const missing = computeDraftReasons(after);
  if (missing.length === 0) return [];
  const alreadyMissing = before && before.status === "active" ? computeDraftReasons(before) : [];
  return missing.filter((r) => !alreadyMissing.includes(r));
}

export { publishBlockedMessage };

/** Does this save turn the product public without any photo? (a live product that never had one is left alone) */
export function publishesWithoutPhoto({ after, afterStatus, before }) {
  if (afterStatus !== "active" || hasPhoto(after)) return false;
  const wasLiveWithoutPhoto = before && before.status === "active" && !hasPhoto(before);
  return !wasLiveWithoutPhoto;
}

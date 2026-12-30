/**
 * The list of "Add Product" forms of the Form Builder, and how a header category uses one of them.
 *
 * The header keeps a copy of what the seller screens already read (productFormType + customForm), so picking a
 * form from the list needs nothing new in the seller web / app. Changing a form updates every header that uses it.
 */
import ProductForm from "../../models/productForm.js";
import Category from "../../models/category.js";
import { cleanCustomForm, isUsableCustomForm } from "./customFormRules.js";
import { escapeRegex } from "../../utils/regex.js";

const field = (label, required = false, type = "text") => ({ label, type, options: [], required });

/**
 * The ready rows. Mobile and Grocery describe what their own seller screens ask today, so that the admin can
 * start changing from there. The labels are the keys products already keep in `specifications`.
 */
export const READY_ROWS = {
  mobile: {
    name: "Mobile form",
    kind: "mobile",
    fields: [
      field("Display", true),
      field("Camera", true),
      field("Battery", true),
      field("Processor"),
      field("Operating System"),
      field("Network"),
      field("Warranty"),
    ],
    variantOptions: [
      { name: "RAM", values: ["2 GB", "3 GB", "4 GB", "6 GB", "8 GB", "12 GB", "16 GB"], hasImages: false },
      { name: "Storage", values: ["32 GB", "64 GB", "128 GB", "256 GB", "512 GB", "1 TB"], hasImages: false },
      { name: "Color", values: ["Black", "White", "Red", "Blue", "Green", "Yellow", "Pink", "Grey", "Brown", "Purple", "Orange", "Navy"], hasImages: true },
    ],
  },
  grocery: {
    name: "Grocery form",
    kind: "grocery",
    fields: [
      field("Type"),
      field("Manufacturing Date (MFD)"),
      field("Organic", false, "yesno"),
      field("Ingredients"),
      field("Storage Instructions"),
    ],
    variantOptions: [{ name: "Quantity", values: ["250 g", "500 g", "1 kg"], hasImages: true }],
  },
  accessories: {
    name: "Accessories",
    kind: "custom",
    fields: [field("Compatible with"), field("Material"), field("Wireless", false, "yesno"), field("Warranty")],
    variantOptions: [{ name: "Color", values: ["Black", "White", "Blue"], hasImages: true }],
  },
};

const BUILT_IN_KINDS = ["mobile", "grocery"];

/** Mobile / Grocery that the admin did not change: the seller gets their own screen, as before. */
export const hasOwnScreen = (form) => BUILT_IN_KINDS.includes(form.kind) && !form.edited;

/** What a header category stores when it uses this form; null = the normal form. */
export function headerSettingsOf(form) {
  if (!form) return { productFormId: null, productFormType: "standard", customForm: null };
  if (hasOwnScreen(form)) return { productFormId: form._id, productFormType: form.kind, customForm: null };
  return {
    productFormId: form._id,
    productFormType: "custom",
    customForm: { title: form.name, fields: form.fields, variantOptions: form.variantOptions },
  };
}

/** True when the fields / variants are no longer those of the ready Mobile / Grocery form. */
export function differsFromReady(kind, form) {
  const shape = (f) => {
    const { fields, variantOptions } = cleanCustomForm({ fields: f.fields, variantOptions: f.variantOptions });
    return JSON.stringify({ fields, variantOptions });
  };
  return shape(form) !== shape(READY_ROWS[kind]);
}

const sameName = (name) => ({ $regex: `^${escapeRegex(name)}$`, $options: "i" });

export const nameIsTaken = async (name, exceptId = null) =>
  Boolean(await ProductForm.exists({ name: sameName(name), deleted: false, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }));

export async function freeName(base) {
  const start = String(base || "Form").trim().slice(0, 36) || "Form";
  let name = start;
  for (let i = 2; await nameIsTaken(name); i += 1) name = `${start} ${i}`;
  return name;
}

// two admins opening the page at once may try to create the same row: the unique index keeps one
const insertOnce = async (filter, row) => {
  try {
    await ProductForm.updateOne(filter, { $setOnInsert: row }, { upsert: true });
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
};

/**
 * Creates the ready rows once, and brings in the forms that were saved directly on a header category before the
 * list existed. Safe to call every time. Returns the ids of the header categories it touched.
 */
export async function ensureFormLibrary() {
  const touched = [];
  for (const key of BUILT_IN_KINDS) await insertOnce({ seedKey: key }, { ...READY_ROWS[key], seedKey: key });

  const old = await Category.find({ type: "header", productFormId: null, customForm: { $ne: null } })
    .select("name productFormType customForm")
    .lean();
  for (const header of old) {
    if (!isUsableCustomForm(header.customForm)) continue;
    const name = await freeName(header.customForm.title || header.name);
    const isAccessories = [name, header.name].some((n) => String(n).trim().toLowerCase() === "accessories");
    const seedKey = isAccessories && !(await ProductForm.exists({ seedKey: "accessories" })) ? "accessories" : null;
    await insertOnce(
      { sourceHeaderId: header._id },
      {
        name,
        kind: "custom",
        fields: header.customForm.fields || [],
        variantOptions: header.customForm.variantOptions,
        ...(seedKey ? { seedKey } : {}),
      },
    );
    const row = await ProductForm.findOne({ sourceHeaderId: header._id }).lean();
    // a header that had been switched to another form only loses its spare copy; the form is in the list now
    await Category.updateOne(
      { _id: header._id },
      { $set: header.productFormType === "custom" ? headerSettingsOf(row) : { customForm: null } },
    );
    touched.push(header._id);
  }

  const hasAccessories = await ProductForm.exists({ $or: [{ seedKey: "accessories" }, { name: sameName("Accessories") }] });
  if (!hasAccessories) await insertOnce({ seedKey: "accessories" }, { ...READY_ROWS.accessories, seedKey: "accessories" });

  for (const kind of BUILT_IN_KINDS) {
    const row = await ProductForm.findOne({ seedKey: kind, deleted: false, edited: false }).select("_id").lean();
    if (row) await Category.updateMany({ type: "header", productFormType: kind, productFormId: null }, { $set: { productFormId: row._id } });
  }
  return touched;
}

/** Gives every header using the form its current version (or the normal form when `form` is null). */
export async function applyToHeaders(formId, form) {
  const ids = (await Category.find({ productFormId: formId }).select("_id").lean()).map((c) => c._id);
  if (ids.length) await Category.updateMany({ _id: { $in: ids } }, { $set: headerSettingsOf(form) });
  return ids;
}

/** Form Builder (admin): the list of named "Add Product" forms. */
import mongoose from "mongoose";
import ProductForm from "../models/productForm.js";
import Category from "../models/category.js";
import handleResponse from "../utils/helper.js";
import { cleanCustomForm } from "../services/product/customFormRules.js";
import { ProductRuleError } from "../services/product/productRules.js";
import {
  READY_ROWS,
  applyToHeaders,
  differsFromReady,
  ensureFormLibrary,
  freeName,
  hasOwnScreen,
  nameIsTaken,
} from "../services/product/formLibrary.js";
import { dropCategoryCaches } from "./categoryController.js";

const dropCaches = (ids) => Promise.all(ids.map((id) => dropCategoryCaches(id)));

const rowOf = (form, usedBy = []) => ({
  _id: String(form._id),
  name: form.name,
  kind: form.kind,
  ownScreen: hasOwnScreen(form),
  changed: form.kind !== "custom" && form.edited === true,
  fields: form.fields,
  variantOptions: form.variantOptions,
  usedBy,
});

const findForm = (id) => (mongoose.Types.ObjectId.isValid(String(id || "")) ? ProductForm.findById(id) : null);

/** The name and the cleaned definition out of what the admin sent; throws ProductRuleError. */
async function readBody(body, exceptId) {
  const name = String(body?.name || "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (!name) throw new ProductRuleError("Please give the form a name.");
  if (await nameIsTaken(name, exceptId)) throw new ProductRuleError(`There is already a form named "${name}". Please use another name.`);
  const { fields, variantOptions } = cleanCustomForm({ fields: body?.fields, variantOptions: body?.variantOptions });
  return { name, fields, variantOptions };
}

const failed = (res, error, what) =>
  error instanceof ProductRuleError
    ? handleResponse(res, 400, error.message)
    : handleResponse(res, 500, `${what}: ${error.message}`);

export const listProductForms = async (req, res) => {
  try {
    await dropCaches(await ensureFormLibrary());
    const [forms, headers] = await Promise.all([
      ProductForm.find().sort({ createdAt: 1, _id: 1 }).lean(),
      Category.find({ type: "header", productFormId: { $ne: null } }).select("name productFormId").lean(),
    ]);
    const usedBy = (id) => headers.filter((h) => String(h.productFormId) === String(id)).map((h) => h.name);
    // plain lists inside one object, so the answer keeps them as lists
    return handleResponse(res, 200, "Forms fetched", {
      forms: forms.filter((f) => !f.deleted).map((f) => rowOf(f, usedBy(f._id))),
      removed: forms.filter((f) => f.deleted && f.kind !== "custom").map((f) => ({ _id: String(f._id), name: f.name })),
    });
  } catch (error) {
    return failed(res, error, "Could not load the forms");
  }
};

export const createProductForm = async (req, res) => {
  try {
    const form = await ProductForm.create({ ...(await readBody(req.body)), kind: "custom" });
    return handleResponse(res, 201, `"${form.name}" is saved. You can now choose it in a header category.`, rowOf(form.toObject()));
  } catch (error) {
    return failed(res, error, "Could not save the form");
  }
};

export const updateProductForm = async (req, res) => {
  try {
    const form = await findForm(req.params.formId);
    if (!form || form.deleted) return handleResponse(res, 404, "This form does not exist any more.");
    const next = await readBody(req.body, form._id);
    form.set(next);
    if (form.kind !== "custom") form.edited = differsFromReady(form.kind, next);
    await form.save();
    await dropCaches(await applyToHeaders(form._id, form.toObject()));
    return handleResponse(res, 200, `"${form.name}" is saved.`, rowOf(form.toObject()));
  } catch (error) {
    return failed(res, error, "Could not save the form");
  }
};

export const deleteProductForm = async (req, res) => {
  try {
    const form = await findForm(req.params.formId);
    if (!form || form.deleted) return handleResponse(res, 404, "This form does not exist any more.");
    if (form.seedKey) {
      form.deleted = true;
      await form.save();
    } else {
      await form.deleteOne();
    }
    await dropCaches(await applyToHeaders(form._id, null));
    return handleResponse(res, 200, `"${form.name}" is deleted.`);
  } catch (error) {
    return failed(res, error, "Could not delete the form");
  }
};

/** Mobile / Grocery: back to the original form (also after it was deleted). */
export const restoreProductForm = async (req, res) => {
  try {
    const form = await findForm(req.params.formId);
    const ready = form && READY_ROWS[form.seedKey];
    if (!ready || form.kind === "custom") return handleResponse(res, 404, "Only the Mobile and Grocery forms can be brought back.");
    if (await nameIsTaken(form.name, form._id)) form.name = await freeName(form.name);
    form.set({ fields: ready.fields, variantOptions: ready.variantOptions, edited: false, deleted: false });
    await form.save();
    await dropCaches(await applyToHeaders(form._id, form.toObject()));
    return handleResponse(res, 200, `"${form.name}" is the original form again.`, rowOf(form.toObject()));
  } catch (error) {
    return failed(res, error, "Could not bring the form back");
  }
};

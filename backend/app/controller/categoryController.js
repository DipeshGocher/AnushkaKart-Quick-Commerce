import Category from "../models/category.js";
import Product from "../models/product.js";
import handleResponse from "../utils/helper.js";
import getPagination from "../utils/pagination.js";
import { buildKey, getOrSet, getTTL, invalidate, set as cacheSet } from "../services/cacheService.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import mongoose from "mongoose";
import { invalidateCategoryName } from "../services/entityNameCache.js";
import { buildSearchRegex } from "../utils/regex.js";
import { getErrorStatus } from "../utils/httpError.js";
import { cleanCustomForm, isUsableCustomForm } from "../services/product/customFormRules.js";
import { ProductRuleError } from "../services/product/productRules.js";

// The heading each promise-badge symbol carries (same names as the admin dropdown).
const BADGE_HEADINGS = {
  return: "Easy Return",
  cod: "Cash on Delivery",
  warranty: "Warranty",
  quality: "Quality Assured",
  delivery: "Express Delivery",
  truck: "Doorstep Delivery",
  ban: "Non-Returnable",
  clock: "Timely Support",
};

function normalizeUrl(value) {
  if (!value || typeof value !== "string") return "";
  const normalized = value.trim();
  if (!normalized) return "";
  if (!/^https?:\/\//i.test(normalized)) {
    return "";
  }
  return normalized;
}

function categoryCacheKey({ tree = false, type = "all", catalogType = "all" } = {}) {
  return buildKey("catalog", "categories", `${tree ? "tree" : "flat"}:${type || "all"}:${catalogType || "all"}`);
}

function normalizeParentId(parentId) {
  if (!parentId) return null;
  const raw = String(parentId).trim();
  if (!raw || raw === "null" || raw === "undefined") return null;
  if (!mongoose.Types.ObjectId.isValid(raw)) return "__INVALID__";
  return new mongoose.Types.ObjectId(raw);
}

async function validateParentForType(type, parentId) {
  if (type === "header") return true;
  if (!parentId) return false;

  try {
    const parent = await Category.findById(parentId).select("type").lean();
    if (!parent) return false;
    
    // Strict hierarchy check
    if (type === "category" && parent.type !== "header") return false;
    if (type === "subcategory" && parent.type !== "category") return false;
    
    return true;
  } catch (err) {
    return false;
  }
}

/* ===============================
   GET ALL CATEGORIES (Hierarchy)
 ================================ */
export const getCategories = async (req, res) => {
  try {
    const { flat, tree, type, catalogType } = req.query;
    const isAdmin = Boolean(
      req.baseUrl?.includes("/admin") ||
      req.originalUrl?.includes("/admin") ||
      req.headers["x-admin-request"]
    );

    if (tree === "true") {
      const cacheKey = categoryCacheKey({ tree: true, type: "header", catalogType: catalogType || "grocery" });
      const fetchTreeCategories = async () => {
        const selectFields = "name slug image iconId type parentId headerColor headerFontColor headerIconColor sortOrder catalogType isFeatured trustBadges deliveryMode adminCommission adminCommissionValue handlingFees handlingFeeValue productFormType customForm";
          const matchQuery = { type: "header" };
          if (catalogType === "refurbished") {
            matchQuery.catalogType = "refurbished";
          } else if (catalogType === "all") {
            // no catalogType filter
          } else {
            matchQuery.catalogType = { $ne: "refurbished" };
          }

          const childMatch = catalogType === "refurbished"
            ? { catalogType: "refurbished" }
            : catalogType === "all"
              ? {}
              : { catalogType: { $ne: "refurbished" } };

          // Fetch categories and product counts in parallel
          const [rawCategories, counts] = await Promise.all([
            Category.find(matchQuery)
              .select(selectFields)
              .populate({
                path: "children",
                select: selectFields,
                match: childMatch,
                options: { sort: { sortOrder: 1, name: 1 } },
                populate: {
                  path: "children",
                  select: selectFields,
                  match: childMatch,
                  options: { sort: { sortOrder: 1, name: 1 } },
                },
              })
              .sort({ sortOrder: 1, name: 1, _id: 1 })
              .lean(),
            Product.aggregate([
              { $match: { status: "active", approvalStatus: "approved" } },
              { $group: { _id: "$categoryId", count: { $sum: 1 } } }
            ]),
          ]);
          const countMap = {};
          counts.forEach(c => {
            if (c._id) countMap[c._id.toString()] = c.count;
          });

          // Helper to recursively set count
          const processCategory = (cat) => {
            const idStr = String(cat._id || cat.id);
            cat.productCount = countMap[idStr] || 0;
            if (cat.children && Array.isArray(cat.children)) {
              cat.children.forEach(processCategory);
            }
          };

          rawCategories.forEach(processCategory);
          return rawCategories;
        };

      let categories = (isAdmin || req.query._t)
        ? await fetchTreeCategories()
        : await getOrSet(cacheKey, fetchTreeCategories, getTTL("categories"));

      // An EMPTY category list must never stay cached. It happens when the server was pointed at an empty
      // (or wrong) database for a while: the empty answer used to be remembered for an hour, so the
      // categories stayed missing even after the right database came back. Ask the database again, and
      // cache only a non-empty answer.
      if (Array.isArray(categories) && categories.length === 0 && !isAdmin && !req.query._t) {
        categories = await fetchTreeCategories();
        if (categories.length > 0) await cacheSet(cacheKey, categories, getTTL("categories"));
        else await invalidate(cacheKey);
      }

      return handleResponse(res, 200, "Category tree fetched", categories);
    }

    const pageParam = req.query.page;
    const limitParam = req.query.limit;
    if (pageParam != null || limitParam != null) {
      const { page, limit, skip } = getPagination(req, {
        defaultLimit: 25,
        maxLimit: 100,
      });
      const query = {};
      if (type === "header" || type === "category" || type === "subcategory") {
        query.type = type;
      }
      if (catalogType === "refurbished") {
        query.catalogType = "refurbished";
      } else if (catalogType === "all") {
        // no catalogType filter
      } else {
        query.catalogType = { $ne: "refurbished" };
      }
      if (req.query.isFeatured !== undefined) {
        query.isFeatured = req.query.isFeatured === "true" || req.query.isFeatured === true;
      }
      const search = (req.query.search || "").trim();
      const parentId = req.query.parentId || req.query.parentId; // Support both naming variants

      if (search) {
        // P3-5: same substring search; user input is now regex-escaped.
        const safe = buildSearchRegex(String(search), { anchored: false });
        query.$or = [
          { name: safe },
          { slug: safe },
        ];
      }
      
      if (parentId && parentId !== "all") {
        query.parentId = parentId;
      }

      // Fetch items, total count, and product counts in parallel
      const [items, total, counts] = await Promise.all([
        Category.find(query).sort({ sortOrder: 1, name: 1 }).skip(skip).limit(limit).lean(),
        Category.countDocuments(query),
        Product.aggregate([
          { $match: { status: "active", approvalStatus: "approved" } },
          { $group: { _id: "$categoryId", count: { $sum: 1 } } }
        ]),
      ]);
      const countMap = {};
      counts.forEach(c => {
        if (c._id) countMap[c._id.toString()] = c.count;
      });

      items.forEach(cat => {
        const idStr = String(cat._id || cat.id);
        cat.productCount = countMap[idStr] || 0;
      });

      return handleResponse(res, 200, "Categories fetched successfully", {
        items,
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      });
    }

    const query = {};
    if (type === "header" || type === "category" || type === "subcategory") {
      query.type = type;
    }
    if (catalogType === "refurbished") {
      query.catalogType = "refurbished";
    } else if (catalogType === "all") {
      // no catalogType filter
    } else {
      query.catalogType = { $ne: "refurbished" };
    }
    if (req.query.isFeatured !== undefined) {
      query.isFeatured = req.query.isFeatured === "true" || req.query.isFeatured === true;
    }
    const cacheKey = categoryCacheKey({ tree: false, type: query.type || "all", catalogType: catalogType || "grocery", isFeatured: req.query.isFeatured });
    const fetchFlatCategories = async () => {
      // Fetch categories and product counts in parallel
      const [rawCategories, counts] = await Promise.all([
        Category.find(query).sort({ sortOrder: 1, name: 1, _id: 1 }).lean(),
        Product.aggregate([
          { $match: { status: "active", approvalStatus: "approved" } },
          { $group: { _id: "$categoryId", count: { $sum: 1 } } }
        ]),
      ]);
      const countMap = {};
      counts.forEach(c => {
        if (c._id) countMap[c._id.toString()] = c.count;
      });

      rawCategories.forEach(cat => {
        const idStr = String(cat._id || cat.id);
        cat.productCount = countMap[idStr] || 0;
      });

      return rawCategories;
    };

    const categories = (isAdmin || req.query._t)
      ? await fetchFlatCategories()
      : await getOrSet(cacheKey, fetchFlatCategories, getTTL("categories"));

    return handleResponse(
      res,
      200,
      "Categories fetched successfully",
      categories,
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* A page link (slug) is unique across all categories. When the wanted one is taken,
   add the parent's link behind it ("new-laptop", same as the Excel upload), then a number as the last resort.
   The special "all" header is never renamed - a second one is refused (returns null). */
async function makeUniqueSlug(wanted, parentId, excludeId) {
  const base = String(wanted || "").trim().toLowerCase();
  if (!base) return base;
  const taken = async (s) => {
    const q = { slug: s };
    if (excludeId) q._id = { $ne: excludeId };
    return !!(await Category.exists(q));
  };
  if (!(await taken(base))) return base;
  if (base === "all") return null;
  if (parentId && mongoose.Types.ObjectId.isValid(String(parentId))) {
    const parent = await Category.findById(parentId).select("slug").lean();
    const withParent = parent?.slug ? `${base}-${parent.slug}` : "";
    if (withParent && !(await taken(withParent))) return withParent;
  }
  const stem = base;
  for (let n = 2; n < 50; n += 1) {
    const next = `${stem}-${n}`;
    if (!(await taken(next))) return next;
  }
  return null;
}

/* ===============================
   CREATE CATEGORY
 ================================ */
export const createCategory = async (req, res) => {
  try {
    const categoryData = {};
    const allowedKeys = ["name", "slug", "description", "type", "parentId", "status", "iconId", "headerColor", "headerFontColor", "headerIconColor", "adminCommission", "adminCommissionType", "adminCommissionValue", "handlingFees", "handlingFeeType", "handlingFeeValue", "isKitCategory", "isFeatured", "sortOrder", "catalogType", "mappedAttributes", "trustBadges", "deliveryMode", "financeEnabled", "productFormType"];
    
    // Strict Whitelisting and Sanitization
    for (const key of allowedKeys) {
      if (Object.prototype.hasOwnProperty.call(req.body, key)) {
        const val = req.body[key];
        // Stripping objects {} that could cause cast errors in Mongoose
        if (val !== null && typeof val === "object" && !Array.isArray(val) && !(val instanceof mongoose.Types.ObjectId)) {
           continue;
        }
        categoryData[key] = val;
      }
    }

    if (typeof categoryData.mappedAttributes === "string") {
      try {
        categoryData.mappedAttributes = JSON.parse(categoryData.mappedAttributes);
      } catch (e) {
        categoryData.mappedAttributes = [];
      }
    }
    if (typeof categoryData.trustBadges === "string") {
      try {
        categoryData.trustBadges = JSON.parse(categoryData.trustBadges);
      } catch (e) {
        categoryData.trustBadges = [];
      }
    }
    if (Array.isArray(categoryData.trustBadges)) {
      categoryData.trustBadges = categoryData.trustBadges
        .slice(0, 3)
        .map((b) => {
          const icon = String(b?.icon || "return").trim().slice(0, 30);
          // a badge is a symbol; without its own heading it carries the name of the symbol
          return { icon, title: String(b?.title || "").trim().slice(0, 60) || BADGE_HEADINGS[icon] || "" };
        })
        .filter((b) => b.title);
    }


    if (categoryData.isFeatured !== undefined) {
      categoryData.isFeatured = categoryData.isFeatured === true || categoryData.isFeatured === "true" || categoryData.isFeatured === 1 || categoryData.isFeatured === "1";
    }
    if (categoryData.financeEnabled !== undefined) {
      categoryData.financeEnabled = [true, "true", 1, "1"].includes(categoryData.financeEnabled);
    }
    if (categoryData.productFormType !== undefined) {
      // only a header can have the mobile / grocery form; anything else is the normal form
      const isHeader = categoryData.type === undefined || categoryData.type === "header";
      const wantedForm = String(categoryData.productFormType).trim();
      categoryData.productFormType = isHeader && (wantedForm === "mobile" || wantedForm === "grocery") ? wantedForm : "standard";
    }
    
    // Handle Images
    if (req.file) {
      try {
        const url = await uploadToCloudinary(req.file.buffer, "categories", {
          mimeType: req.file.mimetype,
          resourceType: "image",
        });
        categoryData.image = url;
      } catch (err) {
        console.error("Cloudinary upload failed for category:", err);
      }
    } else if (typeof req.body.image === 'string' && req.body.image.trim() !== '') {
      categoryData.image = req.body.image.trim();
    } else {
       // FORCED FIX: Ensure no phantom object remains
       delete categoryData.image; 
    }

    // Explicitly validate Parent ID hierarchy
    const normalizedParentId = normalizeParentId(categoryData.parentId);
    if (normalizedParentId === "__INVALID__") {
      return handleResponse(res, 400, "The Parent ID format is invalid");
    }
    categoryData.parentId = normalizedParentId;

    const type = String(categoryData.type || "").trim();
    if (!["header", "category", "subcategory"].includes(type)) {
      return handleResponse(res, 400, `The category type is invalid: ${type}`);
    }

    const parentOk = await validateParentForType(type, categoryData.parentId);
    if (!parentOk) {
      if (type === "category") return handleResponse(res, 400, "Level 2 Category must be linked to a Level 1 Header category");
      if (type === "subcategory") return handleResponse(res, 400, "Level 3 Subcategory must be linked to a Level 2 Category");
    }

    // The page link must be unique, but the same name can live under two headers
    // (New Mobile / New Laptop) - so a taken link gets the parent's name added.
    const slugResult = await makeUniqueSlug(categoryData.slug, categoryData.parentId, null);
    if (!slugResult) return handleResponse(res, 400, "The URL Slug already exists; please use a unique name");
    categoryData.slug = slugResult;

    // Inherit catalogType from parent if parentId exists and catalogType not provided
    if (categoryData.parentId && !categoryData.catalogType) {
      const parentCat = await Category.findById(categoryData.parentId).select("catalogType").lean();
      if (parentCat && parentCat.catalogType) {
        categoryData.catalogType = parentCat.catalogType;
      }
    }

    const category = await Category.create(categoryData);
    
    Promise.allSettled([
      invalidate(buildKey("catalog", "categories", "*")),
      invalidate("cache:catalog:categories:*"),
      invalidate("cache:*:catalog:categories:*"),
      invalidate(buildKey("catalog", "productList", "*")),
      invalidate(buildKey("catalog", "product", "*")),
      invalidate(buildKey("experience", "hero", "*")), // Home / header page blocks show category names and pictures
    ]).catch(err => {
      console.warn("[Category] Cache invalidation warning:", err.message);
    });

    return handleResponse(res, 201, "Category created successfully", category);
  } catch (error) {
    if (error.code === 11000) return handleResponse(res, 400, "Duplicate record found; Slug must be unique");
    if (error?.name === "ValidationError" || error?.name === "CastError") return handleResponse(res, 400, error.message);
    return handleResponse(res, 500, `Category operation failed: ${error.message}`);
  }
};

/* ===============================
   UPDATE CATEGORY
 ================================ */
export const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(String(id || ""))) {
      return handleResponse(res, 400, "Invalid category ID");
    }

    const categoryData = {};
    const allowedKeys = ["name", "slug", "description", "type", "parentId", "status", "iconId", "headerColor", "headerFontColor", "headerIconColor", "adminCommission", "adminCommissionType", "adminCommissionValue", "handlingFees", "handlingFeeType", "handlingFeeValue", "isFeatured", "sortOrder", "catalogType", "mappedAttributes", "trustBadges", "deliveryMode", "financeEnabled", "productFormType"];
    
    for (const key of allowedKeys) {
      if (Object.prototype.hasOwnProperty.call(req.body, key)) {
        const val = req.body[key];
        if (val !== null && typeof val === "object" && !Array.isArray(val) && !(val instanceof mongoose.Types.ObjectId)) {
           continue;
        }
        categoryData[key] = val;
      }
    }

    if (typeof categoryData.mappedAttributes === "string") {
      try {
        categoryData.mappedAttributes = JSON.parse(categoryData.mappedAttributes);
      } catch (e) {
        categoryData.mappedAttributes = [];
      }
    }
    if (typeof categoryData.trustBadges === "string") {
      try {
        categoryData.trustBadges = JSON.parse(categoryData.trustBadges);
      } catch (e) {
        categoryData.trustBadges = [];
      }
    }
    if (Array.isArray(categoryData.trustBadges)) {
      categoryData.trustBadges = categoryData.trustBadges
        .slice(0, 3)
        .map((b) => {
          const icon = String(b?.icon || "return").trim().slice(0, 30);
          // a badge is a symbol; without its own heading it carries the name of the symbol
          return { icon, title: String(b?.title || "").trim().slice(0, 60) || BADGE_HEADINGS[icon] || "" };
        })
        .filter((b) => b.title);
    }


    if (categoryData.isFeatured !== undefined) {
      categoryData.isFeatured = categoryData.isFeatured === true || categoryData.isFeatured === "true" || categoryData.isFeatured === 1 || categoryData.isFeatured === "1";
    }
    if (categoryData.financeEnabled !== undefined) {
      categoryData.financeEnabled = [true, "true", 1, "1"].includes(categoryData.financeEnabled);
    }
    if (categoryData.productFormType !== undefined) {
      // only a header can have the mobile / grocery form; anything else is the normal form
      const isHeader = categoryData.type === undefined || categoryData.type === "header";
      const wantedForm = String(categoryData.productFormType).trim();
      categoryData.productFormType = isHeader && (wantedForm === "mobile" || wantedForm === "grocery") ? wantedForm : "standard";
      // "custom" stays only for a header that already has a saved form from the Form Builder
      if (isHeader && wantedForm === "custom") {
        const saved = await Category.findById(id).select("customForm").lean();
        categoryData.productFormType = isUsableCustomForm(saved?.customForm) ? "custom" : "standard";
      }
    }

    if (req.file) {
      try {
        const url = await uploadToCloudinary(req.file.buffer, "categories", {
          mimeType: req.file.mimetype,
          resourceType: "image",
        });
        categoryData.image = url;
      } catch (err) {
        console.error("Cloudinary upload failed for category update:", err);
        return handleResponse(res, 400, `Image update failed: ${err.message}`);
      }
    } else if (typeof req.body.image === 'string' && req.body.image.trim() !== '') {
      categoryData.image = req.body.image.trim();
    } else if (req.body.image === "") {
        categoryData.image = "";
    } else {
        if (req.body.image && typeof req.body.image === 'object') delete categoryData.image;
    }

    const existing = await Category.findById(id).select("type parentId").lean();
    if (!existing) return handleResponse(res, 404, "Category not found");

    const hasParentId = Object.prototype.hasOwnProperty.call(categoryData, "parentId");
    if (hasParentId) {
      const normalizedParentId = normalizeParentId(categoryData.parentId);
      if (normalizedParentId === "__INVALID__") return handleResponse(res, 400, "Invalid parentId format");
      categoryData.parentId = normalizedParentId;
    }

    const type = String(categoryData.type || existing.type || "").trim();
    const parentToValidate = hasParentId ? categoryData.parentId : existing.parentId;
    
    const parentOk = await validateParentForType(type, parentToValidate);
    if (!parentOk) {
      if (type === "category") return handleResponse(res, 400, "Level 2 Category must be linked to a Level 1 Header category");
      if (type === "subcategory") return handleResponse(res, 400, "Level 3 Subcategory must be linked to a Level 2 Category");
    }

    if (categoryData.slug !== undefined) {
      const slugResult = await makeUniqueSlug(categoryData.slug, parentToValidate, id);
      if (!slugResult) return handleResponse(res, 400, "The URL Slug already exists; please use a unique name");
      categoryData.slug = slugResult;
    }

    const updatedCategory = await Category.findByIdAndUpdate(
      id,
      { $set: categoryData },
      { new: true, runValidators: true },
    );

    if (!updatedCategory) return handleResponse(res, 404, "Category not found");

    Promise.allSettled([
      invalidate(buildKey("catalog", "categories", "*")),
      invalidate("cache:catalog:categories:*"),
      invalidate("cache:*:catalog:categories:*"),
      invalidate(buildKey("catalog", "productList", "*")),
      invalidate(buildKey("catalog", "product", "*")),
      invalidate(buildKey("experience", "hero", "*")), // Home / header page blocks show category names and pictures
      invalidateCategoryName(id),
      invalidate(buildKey("catalog", "categoryMeta", String(id))),
    ]).catch(err => {
      console.warn("[Category] Cache invalidation warning:", err.message);
    });

    return handleResponse(res, 200, "Category updated successfully", updatedCategory);
  } catch (error) {
    if (error.code === 11000) return handleResponse(res, 400, "Slug already exists");
    if (error?.name === "ValidationError" || error?.name === "CastError") return handleResponse(res, 400, error.message);
    return handleResponse(res, 500, `Category operation failed: ${error.message}`);
  }
};

/* ===============================
   FORM BUILDER: save / remove the custom Add Product form of a header
 ================================ */
const dropCategoryCaches = (id) =>
  Promise.allSettled([
    invalidate(buildKey("catalog", "categories", "*")),
    invalidate("cache:catalog:categories:*"),
    invalidate("cache:*:catalog:categories:*"),
    invalidate(buildKey("catalog", "productList", "*")),
    invalidate(buildKey("catalog", "product", "*")),
    invalidateCategoryName(id),
    invalidate(buildKey("catalog", "categoryMeta", String(id))),
  ]).catch((err) => console.warn("[Category] Cache invalidation warning:", err.message));

export const saveCustomForm = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(String(id || ""))) return handleResponse(res, 400, "Invalid category ID");
    const header = await Category.findById(id).select("type").lean();
    if (!header) return handleResponse(res, 404, "Category not found");
    if (header.type !== "header") return handleResponse(res, 400, "A product form can only be made for a Header category.");

    let form;
    try {
      form = cleanCustomForm(req.body);
    } catch (err) {
      if (err instanceof ProductRuleError) return handleResponse(res, 400, err.message);
      throw err;
    }
    const updated = await Category.findByIdAndUpdate(id, { $set: { customForm: form, productFormType: "custom" } }, { new: true, runValidators: true });
    dropCategoryCaches(id);
    return handleResponse(res, 200, "The form is saved. Sellers of this category now see it.", updated);
  } catch (error) {
    return handleResponse(res, 500, `Could not save the form: ${error.message}`);
  }
};

export const removeCustomForm = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(String(id || ""))) return handleResponse(res, 400, "Invalid category ID");
    const header = await Category.findById(id).select("productFormType").lean();
    if (!header) return handleResponse(res, 404, "Category not found");
    const $set = { customForm: null };
    // only the form of this builder goes back to the normal form; a mobile / grocery header keeps its own form
    if (header.productFormType === "custom") $set.productFormType = "standard";
    const updated = await Category.findByIdAndUpdate(id, { $set }, { new: true });
    dropCategoryCaches(id);
    return handleResponse(res, 200, "The custom form is removed. This category uses the normal form again.", updated);
  } catch (error) {
    return handleResponse(res, 500, `Could not remove the form: ${error.message}`);
  }
};

/* ===============================
   DELETE CATEGORY
 ================================ */
export const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;

    const target = await Category.findById(id).select("slug name").lean();
    if (!target) return handleResponse(res, 404, "Category not found");
    if (String(target.slug || "").toLowerCase() === "all" || String(target.name || "").toLowerCase() === "all") {
      return handleResponse(res, 400, "The 'All' category is a core system category and cannot be deleted");
    }

    const deleteWithChildren = async (parentId) => {
      const children = await Category.find({ parentId });
      for (const child of children) {
        await deleteWithChildren(child._id);
      }
      await Category.findByIdAndDelete(parentId);
    };

    await deleteWithChildren(id);
    
    Promise.allSettled([
      invalidate(buildKey("catalog", "categories", "*")),
      invalidate("cache:catalog:categories:*"),
      invalidate("cache:*:catalog:categories:*"),
      invalidate(buildKey("catalog", "productList", "*")),
      invalidate(buildKey("catalog", "product", "*")),
      invalidate(buildKey("experience", "hero", "*")), // Home / header page blocks show category names and pictures
      invalidateCategoryName(id),
      invalidate(buildKey("catalog", "categoryMeta", String(id))),
    ]).catch(err => {
      console.warn("[Category] Cache invalidation warning:", err.message);
    });

    return handleResponse(res, 200, "Category and all descendants deleted");
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

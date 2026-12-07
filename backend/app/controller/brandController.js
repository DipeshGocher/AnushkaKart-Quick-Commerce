import mongoose from "mongoose";
import Brand, { brandNameKey } from "../models/brand.js";
import Category from "../models/category.js";
import Product from "../models/product.js";
import { handleResponse } from "../utils/helper.js";
import { getErrorStatus } from "../utils/httpError.js";
import { slugify } from "../utils/slugify.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import { buildKey, invalidate } from "../services/cacheService.js";
import { enqueueProductIndex } from "../services/searchSyncService.js";
import logger from "../services/logger.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const cleanText = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");

class BrandInputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const brandForPicker = (b) => ({
  _id: b._id,
  name: b.name,
  slug: b.slug,
  logo: b.logo || "",
  storeName: b.storeName || `${b.name} Store`,
  headerIds: (b.headerIds || []).map(String),
});

async function dropBrandCaches() {
  try {
    await invalidate(buildKey("catalog", "product", "*"));
    await invalidate(buildKey("catalog", "productList", "*"));
  } catch (err) {
    logger.error("Brand cache invalidation error", { scope: "brandController", error: err });
  }
}

/** [headerId, ...] as sent (array, JSON text or comma text) -> checked ObjectIds of real header categories. */
async function readHeaderIds(raw) {
  let list = raw;
  if (typeof list === "string") {
    const text = list.trim();
    if (text.startsWith("[")) {
      try {
        list = JSON.parse(text);
      } catch {
        throw new BrandInputError("The header categories are not valid.");
      }
    } else {
      list = text ? text.split(",") : [];
    }
  }
  if (!Array.isArray(list)) list = list == null || list === "" ? [] : [list];
  const ids = [...new Set(list.map((v) => String(v || "").trim()).filter(Boolean))];
  if (ids.length === 0) throw new BrandInputError("Please select at least one header category for this brand.");
  if (ids.some((v) => !isId(v))) throw new BrandInputError("One of the selected header categories is not valid.");
  const headers = await Category.find({ _id: { $in: ids }, type: "header" }).select("_id").lean();
  if (headers.length !== ids.length) throw new BrandInputError("One of the selected header categories was not found.");
  return ids.map((v) => new mongoose.Types.ObjectId(v));
}

/** The Brand Store URL part: letters, numbers and dashes only. */
function readSlug(raw, fallbackSource) {
  const typed = cleanText(raw).toLowerCase();
  const slug = slugify(typed || fallbackSource);
  if (!slug) throw new BrandInputError("Please enter a Brand Store URL (letters, numbers and dashes).");
  if (typed && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(typed)) {
    throw new BrandInputError("Brand Store URL can only have small letters, numbers and dashes (example: motorola-store).");
  }
  if (slug.length > 60) throw new BrandInputError("Brand Store URL is too long (max 60 characters).");
  return slug;
}

async function uploadPicture(file, folder) {
  if (!file) return "";
  if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.mimetype || "")) {
    throw new BrandInputError("Please upload a picture (JPG, PNG or WEBP).");
  }
  try {
    return await uploadToCloudinary(file.buffer, folder, { mimeType: file.mimetype, resourceType: "image", originalName: file.originalname });
  } catch (err) {
    logger.error("Brand picture upload failed", { scope: "brandController", error: err });
    throw new BrandInputError("The picture could not be uploaded. Please try again.", 502);
  }
}

const fileOf = (req, name) => (req.files && !Array.isArray(req.files) ? req.files[name]?.[0] : null);

const duplicateMessage = (err) => {
  const clash = Object.keys(err?.keyPattern || {});
  if (clash.includes("slug")) return "This Brand Store URL is already used by another brand. Please change it.";
  return "A brand with this name already exists.";
};

/* ------------------------------------------------------------------------------------------ public */

/** Active brands for the product form: ?headerId=<header> gives that header's brands only. */
export const listBrands = async (req, res) => {
  try {
    const query = { status: "active" };
    if (req.query.headerId) {
      if (!isId(req.query.headerId)) return handleResponse(res, 400, "Invalid header category");
      query.headerIds = new mongoose.Types.ObjectId(String(req.query.headerId));
    }
    const brands = await Brand.find(query).sort({ sortOrder: 1, name: 1 }).lean();
    return handleResponse(res, 200, "Brands fetched", brands.map(brandForPicker));
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/** The Brand Store page of the customer: /brand/<slug> */
export const getBrandStore = async (req, res) => {
  try {
    const slug = String(req.params.slug || "").trim().toLowerCase();
    const brand = await Brand.findOne({ slug, status: "active" }).lean();
    if (!brand) return handleResponse(res, 404, "This brand store was not found");
    return handleResponse(res, 200, "Brand store fetched", {
      _id: brand._id,
      name: brand.name,
      slug: brand.slug,
      logo: brand.logo || "",
      banner: brand.banner || "",
      description: brand.description || "",
      storeName: brand.storeName || `${brand.name} Store`,
      headerIds: (brand.headerIds || []).map(String),
    });
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ------------------------------------------------------------------------------------------ admin */

export const adminListBrands = async (req, res) => {
  try {
    const query = {};
    if (req.query.headerId) {
      if (!isId(req.query.headerId)) return handleResponse(res, 400, "Invalid header category");
      query.headerIds = new mongoose.Types.ObjectId(String(req.query.headerId));
    }
    if (req.query.status === "active" || req.query.status === "inactive") query.status = req.query.status;
    const [brands, counts] = await Promise.all([
      Brand.find(query).sort({ sortOrder: 1, name: 1 }).lean(),
      Product.aggregate([
        { $match: { brandId: { $ne: null }, isDeleted: { $ne: true } } },
        { $group: { _id: "$brandId", count: { $sum: 1 } } },
      ]),
    ]);
    const countOf = new Map(counts.map((c) => [String(c._id), c.count]));
    return handleResponse(
      res,
      200,
      "Brands fetched",
      brands.map((b) => ({ ...b, headerIds: (b.headerIds || []).map(String), productCount: countOf.get(String(b._id)) || 0 })),
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const createBrand = async (req, res) => {
  try {
    const name = cleanText(req.body.name);
    if (!name) throw new BrandInputError("Brand name is required.");
    if (name.length > 60) throw new BrandInputError("Brand name is too long (max 60 characters).");
    if (await Brand.exists({ nameKey: brandNameKey(name) })) throw new BrandInputError("A brand with this name already exists.");

    const headerIds = await readHeaderIds(req.body.headerIds);
    const slug = readSlug(req.body.slug, `${name} store`);
    if (await Brand.exists({ slug })) throw new BrandInputError("This Brand Store URL is already used by another brand. Please change it.");

    const logo = (await uploadPicture(fileOf(req, "logo"), "brands")) || cleanText(req.body.logo);
    if (!logo) throw new BrandInputError("Please upload the brand logo.");
    const banner = (await uploadPicture(fileOf(req, "banner"), "brands/banners")) || cleanText(req.body.banner);

    const brand = await Brand.create({
      name,
      nameKey: brandNameKey(name),
      slug,
      logo,
      banner,
      storeName: cleanText(req.body.storeName) || `${name} Store`,
      description: String(req.body.description || "").trim().slice(0, 1000),
      headerIds,
      status: req.body.status === "inactive" ? "inactive" : "active",
      sortOrder: Number.isFinite(Number(req.body.sortOrder)) ? Number(req.body.sortOrder) : 0,
    });
    await dropBrandCaches();
    return handleResponse(res, 201, "Brand created successfully", brand);
  } catch (error) {
    if (error instanceof BrandInputError) return handleResponse(res, error.status, error.message);
    if (error?.code === 11000) return handleResponse(res, 400, duplicateMessage(error));
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const updateBrand = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isId(id)) return handleResponse(res, 400, "Invalid brand ID");
    const brand = await Brand.findById(id);
    if (!brand) return handleResponse(res, 404, "Brand not found");

    const has = (k) => Object.prototype.hasOwnProperty.call(req.body, k);
    let renamed = false;

    if (has("name")) {
      const name = cleanText(req.body.name);
      if (!name) throw new BrandInputError("Brand name is required.");
      if (name.length > 60) throw new BrandInputError("Brand name is too long (max 60 characters).");
      const key = brandNameKey(name);
      if (await Brand.exists({ nameKey: key, _id: { $ne: brand._id } })) throw new BrandInputError("A brand with this name already exists.");
      renamed = name !== brand.name;
      brand.name = name;
      brand.nameKey = key;
    }
    if (has("headerIds")) brand.headerIds = await readHeaderIds(req.body.headerIds);
    if (has("slug")) {
      const slug = readSlug(req.body.slug, brand.slug);
      if (await Brand.exists({ slug, _id: { $ne: brand._id } })) throw new BrandInputError("This Brand Store URL is already used by another brand. Please change it.");
      brand.slug = slug;
    }
    if (has("storeName")) brand.storeName = cleanText(req.body.storeName) || `${brand.name} Store`;
    if (has("description")) brand.description = String(req.body.description || "").trim().slice(0, 1000);
    if (has("status")) brand.status = req.body.status === "inactive" ? "inactive" : "active";
    if (has("sortOrder") && Number.isFinite(Number(req.body.sortOrder))) brand.sortOrder = Number(req.body.sortOrder);

    const logoUrl = await uploadPicture(fileOf(req, "logo"), "brands");
    if (logoUrl) brand.logo = logoUrl;
    else if (has("logo") && cleanText(req.body.logo)) brand.logo = cleanText(req.body.logo);
    const bannerUrl = await uploadPicture(fileOf(req, "banner"), "brands/banners");
    if (bannerUrl) brand.banner = bannerUrl;
    else if (has("banner")) brand.banner = cleanText(req.body.banner); // empty text = remove the banner

    await brand.save();

    if (renamed) {
      // the product keeps a copy of the brand name (search, orders, old screens): keep it in step
      await Product.updateMany({ brandId: brand._id }, { $set: { brand: brand.name } });
      const ids = await Product.find({ brandId: brand._id }).select("_id").limit(1000).lean();
      for (const p of ids) {
        try {
          await enqueueProductIndex(String(p._id));
        } catch {
          /* search index catches up later */
        }
      }
    }
    await dropBrandCaches();
    return handleResponse(res, 200, "Brand updated successfully", brand);
  } catch (error) {
    if (error instanceof BrandInputError) return handleResponse(res, error.status, error.message);
    if (error?.code === 11000) return handleResponse(res, 400, duplicateMessage(error));
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const deleteBrand = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isId(id)) return handleResponse(res, 400, "Invalid brand ID");
    const brand = await Brand.findById(id).lean();
    if (!brand) return handleResponse(res, 404, "Brand not found");
    const used = await Product.countDocuments({ brandId: brand._id, isDeleted: { $ne: true } });
    if (used > 0) {
      return handleResponse(
        res,
        409,
        `${used} product${used === 1 ? " uses" : "s use"} this brand, so it can not be deleted. Switch it off instead (sellers will not see it any more).`,
      );
    }
    await Brand.deleteOne({ _id: brand._id });
    await dropBrandCaches();
    return handleResponse(res, 200, "Brand deleted successfully");
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

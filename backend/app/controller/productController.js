import mongoose from "mongoose";
import Product from "../models/product.js";
import Category from "../models/category.js";
import Brand from "../models/brand.js";
import Order from "../models/order.js";
import Review from "../models/review.js";
import HeroConfig from "../models/heroConfig.js";
import { handleResponse } from "../utils/helper.js";
import { buildVariantMatrix, normalizeOptions, mergeUploadedImages } from "../utils/variantMatrix.js";
import { computeDraftReasons, publishBlockedMessage } from "../utils/draftCheck.js";
import { checkParcelInput } from "../utils/parcelCheck.js";
import { applyBrandRules, checkMobileProduct, checkGroceryProduct, cleanRefurbishedDetails, headerFormOf } from "../services/product/brandAndFormRules.js";
import { checkCustomProduct } from "../services/product/customFormRules.js";
import {
  ProductRuleError,
  coercePricing,
  draftSavedMessage,
  normalizeStatus,
  publishBlockReasons,
  resolveProductCategories,
  resolveSellerSku,
  stripProtectedFields,
  uniqueSlug,
  validatePricing,
} from "../services/product/productRules.js";
import { announceCreatedProduct, announceIfNowOnSale, isOnSale } from "../services/product/newProductNotice.js";
import https from "https";

// Helper function to translate input search terms to English dynamically
function translateToEnglish(text) {
  return new Promise((resolve) => {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(text)}`;
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed && parsed[0] && parsed[0][0] && parsed[0][0][0]) {
            resolve(parsed[0][0][0].trim());
            return;
          }
        } catch (e) {
          // ignore
        }
        resolve(text);
      });
    }).on('error', (err) => {
      logger.error("Translation helper error in products search: " + err.message);
      resolve(text);
    });
  });
}

const SYNONYMS = {
  "lentil": ["dal", "pulse", "pulses"],
  "lentils": ["dal", "pulse", "pulses"],
  "pulse": ["dal", "lentil", "lentils"],
  "pulses": ["dal", "lentil", "lentils"],
  "dal": ["lentil", "lentils", "pulse", "pulses"],
  "oil": ["tel", "oil"],
  "tel": ["oil", "tel"],
  "flour": ["atta", "flour"],
  "atta": ["flour", "atta", "wheat flour"],
  "potato": ["aloo", "potato", "potatoes"],
  "potatoes": ["aloo", "potato", "potatoes"],
  "aloo": ["potato", "potatoes", "aloo"],
  "onion": ["pyaz", "onion", "onions"],
  "onions": ["pyaz", "onion", "onions"],
  "pyaz": ["onion", "onions", "pyaz"],
  "tomato": ["tamatar", "tomato", "tomatoes"],
  "tomatoes": ["tamatar", "tomato", "tomatoes"],
  "tamatar": ["tomato", "tomatoes", "tamatar"],
  "ginger": ["adrak", "ginger"],
  "adrak": ["ginger", "adrak"],
  "garlic": ["lahsun", "garlic"],
  "lahsun": ["garlic", "lahsun"],
  "rice": ["chawal", "rice"],
  "chawal": ["rice", "chawal"],
  "milk": ["doodh", "milk"],
  "doodh": ["milk", "doodh"],
  "cottage cheese": ["paneer", "cottage cheese"],
  "paneer": ["cottage cheese", "paneer"],
  "blessings": ["aashirvaad", "aashirwad", "blessings"],
  "blessing": ["aashirvaad", "aashirwad", "blessing"],
  "bless": ["aashirvaad", "aashirwad", "bless"],
  "aashirvaad": ["blessings", "blessing", "aashirwad", "aashirvaad"],
  "aashirwad": ["blessings", "blessing", "aashirvaad", "aashirwad"]
};

function buildSearchRegexWithSynonyms(word, options) {
  const synonyms = SYNONYMS[word.toLowerCase().trim()] || [];
  return { $regex: wordPattern(word, synonyms, options), $options: "i" };
}

import { slugify } from "../utils/slugify.js";
import getPagination from "../utils/pagination.js";
import {
  parseCustomerCoordinates,
  getNearbySellerIdsForCustomer,
} from "../services/customerVisibilityService.js";
import {
  enqueueProductIndex,
  enqueueProductRemoval,
} from "../services/searchSyncService.js";
import { buildKey, getOrSet, getTTL, invalidate } from "../services/cacheService.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import logger from "../services/logger.js";
import {
  resolveCategoryName,
  resolveSellerName,
  resolveCategoryMeta,
  resolveSellerMeta,
} from "../services/entityNameCache.js";
import {
  PRODUCT_APPROVAL_STATUS,
  getProductApprovalConfig,
  getApprovedOrLegacyFilter,
  buildApprovalStatusFilter,
  normalizeProductModerationFields,
  sanitizeApprovalNote,
  resolveProductApprovalStatus,
} from "../services/productModerationService.js";
import { buildSearchRegex } from "../utils/regex.js";
import { rankProducts, wordPattern, categoryPattern } from "../services/product/searchRank.js";
import { getErrorStatus } from "../utils/httpError.js";

// Phase 3 P3-5: when search term is reasonably specific and the env flag
// is enabled, prefer Mongo's `name + tags` text index over case-insensitive
// regex. Default OFF — keeps existing substring-search semantics so the
// behavior of the customer-facing search bar is unchanged unless explicitly
// opted in by ops.
function isProductTextSearchEnabled() {
  return (
    String(process.env.PRODUCT_SEARCH_USE_TEXT || "false").toLowerCase() === "true"
  );
}

function buildProductListKey(queryParams) {
  const sorted = Object.keys(queryParams)
    .sort()
    .reduce((acc, k) => {
      acc[k] = String(queryParams[k] ?? "").trim().toLowerCase();
      return acc;
    }, {});
  return buildKey("catalog", "productList", JSON.stringify(sorted));
}

function isCustomerVisibilityRequest(req) {
  const role = String(req.user?.role || "").toLowerCase();
  // Admin and seller should not be subject to location filtering
  return !role || (role !== "admin" && role !== "seller" && role !== "delivery");
}

function parseSellerIdFilters({ sellerId, sellerIds }) {
  if (typeof sellerIds === "string" && sellerIds.trim()) {
    return sellerIds
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .map(String);
  }

  if (sellerId) {
    return [String(sellerId)];
  }

  return [];
}

function makeProductSku(name, index = 1) {
  const prefix = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 5) || "item";
  return `${prefix}-${String(index).padStart(3, "0")}`;
}

/** True when the request sends Size/Color style options (variantOptions with at least one option). */
function hasMatrixInput(productData) {
  const parsed = parseJsonIfString(productData.variantOptions);
  return Array.isArray(parsed) && parsed.length > 0;
}

/**
 * Validates Size/Color style options + combinations and fixes price/stock for the listing.
 * Does nothing when the request has no variantOptions field. Throws VariantMatrixError (400).
 */
function applyVariantMatrix(productData, newlyUploadedIdx) {
  if (productData.variantOptions === undefined) return;
  const rawOptions = parseJsonIfString(productData.variantOptions);
  const axes = normalizeOptions(rawOptions);
  if (axes.length === 0) {
    productData.variantOptions = [];
    return;
  }
  const built = buildVariantMatrix(axes, productData.variants, newlyUploadedIdx);
  productData.variantOptions = built.variantOptions;
  productData.variants = built.variants;
  productData.price = built.summary.price;
  productData.salePrice = built.summary.salePrice;
  productData.stock = built.summary.stock;
}

function parseJsonIfString(value) {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function normalizeUrl(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return "";
  // NOTE: "data:" base64 URLs are intentionally NOT accepted here.
  // All images must be uploaded to Cloudinary and stored as https:// URLs.
  if (normalized.startsWith("/") || normalized.startsWith("uploads/")) return normalized;
  if (!/^https?:\/\//i.test(normalized)) return "";
  return normalized;
}

function parseImageList(input) {
  const candidate = parseJsonIfString(input);
  if (Array.isArray(candidate)) {
    return candidate.map((item) => normalizeUrl(item)).filter(Boolean);
  }
  if (typeof candidate === "string" && candidate.includes(",")) {
    return candidate
      .split(",")
      .map((item) => normalizeUrl(item))
      .filter(Boolean);
  }
  const single = normalizeUrl(candidate);
  return single ? [single] : [];
}

function applyMediaFields(productData) {
  const explicitMainImage = normalizeUrl(productData.mainImage || productData.mainImageUrl);
  const galleryImages = parseImageList(productData.galleryImages);
  const genericImages = parseImageList(productData.images);

  const mergedGallery = [...galleryImages, ...genericImages].filter(Boolean);
  if (explicitMainImage) {
    productData.mainImage = explicitMainImage;
  } else if (mergedGallery.length > 0) {
    productData.mainImage = mergedGallery[0];
    mergedGallery.shift();
  } else {
    delete productData.mainImage;
  }

  if (mergedGallery.length > 0) {
    productData.galleryImages = mergedGallery;
  } else if (!Array.isArray(productData.galleryImages)) {
    productData.galleryImages = [];
  }
}

const RESTRICTED_MODERATION_FIELDS = [
  "approvalStatus",
  "approvalRequestedAt",
  "approvalReviewedAt",
  "approvalReviewedBy",
  "approvalNote",
  "lastSubmittedByRole",
];

function stripRestrictedModerationFields(payload = {}) {
  for (const field of RESTRICTED_MODERATION_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      delete payload[field];
    }
  }
}

function normalizeProductDocumentModeration(product) {
  if (!product) return product;
  return normalizeProductModerationFields(product);
}

function normalizeProductListModeration(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => normalizeProductDocumentModeration(item));
}

function buildSellerPendingModerationUpdate() {
  return {
    approvalStatus: PRODUCT_APPROVAL_STATUS.PENDING,
    approvalRequestedAt: new Date(),
    approvalReviewedAt: null,
    approvalReviewedBy: null,
    approvalNote: "",
    lastSubmittedByRole: "seller",
  };
}

export function buildSellerApprovedModerationUpdate() {
  return {
    approvalStatus: PRODUCT_APPROVAL_STATUS.APPROVED,
    approvalRequestedAt: null,
    approvalReviewedAt: null,
    approvalReviewedBy: null,
    approvalNote: "",
    lastSubmittedByRole: "seller",
  };
}

function buildAdminApprovedModerationUpdate(adminId, note = "") {
  return {
    approvalStatus: PRODUCT_APPROVAL_STATUS.APPROVED,
    approvalRequestedAt: null,
    approvalReviewedAt: new Date(),
    approvalReviewedBy: adminId || null,
    approvalNote: sanitizeApprovalNote(note),
    lastSubmittedByRole: "admin",
  };
}

function buildAdminRejectedModerationUpdate(adminId, note = "") {
  return {
    approvalStatus: PRODUCT_APPROVAL_STATUS.REJECTED,
    approvalRequestedAt: null,
    approvalReviewedAt: new Date(),
    approvalReviewedBy: adminId || null,
    approvalNote: sanitizeApprovalNote(note),
    lastSubmittedByRole: "admin",
  };
}

/* ===============================
   GET ALL PRODUCTS (Public/Admin)
================================ */
export const getProducts = async (req, res) => {
  try {
    const {
      search,
      category,
      subcategory,
      header,
      status,
      approvalStatus,
      sellerId,
      featured,
      newArrivals,
      categoryId,
      subcategoryId,
      headerId,
      categoryIds,
      sellerIds,
      sort,
      lat,
      lng,
      conditionType,
      brand,
      brandId,
      topDeal,
      isTopDeal,
    } = req.query;
    const enforceRadius = isCustomerVisibilityRequest(req);

    const query = { isDeleted: { $ne: true } };
    // A refurbished product is a normal product with a "Refurbished" tag: it shows in every list together with
    // the new ones. Only an explicit conditionType=new|refurbished narrows the list ("all" or nothing = everything).
    if (conditionType === "new" || conditionType === "refurbished") {
      query.conditionType = conditionType;
    }

    if (brandId) {
      // the Brand Store page: every product of one brand from the Brand master
      if (!mongoose.Types.ObjectId.isValid(String(brandId))) {
        return handleResponse(res, 400, "Invalid brand");
      }
      query.brandId = new mongoose.Types.ObjectId(String(brandId));
    }
    if (brand && brand !== "all") {
      const brandStr = String(brand).trim();
      if (brandStr) {
        const brandRegex = new RegExp(brandStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        query.$or = [
          { brand: brandRegex },
          { name: brandRegex },
          { tags: brandRegex }
        ];
      }
    }
    let rankTerms = []; // what the best matches are measured against (sort=relevance)
    if (search) {
      const term = String(search).trim();
      if (term) {
        let extractedMaxPrice = null;
        let extractedMinPrice = null;
        let cleanedTerm = term;

        const underMatch = term.match(/(?:under|below|less\s+than|upto|sub)\s*(\d+(?:\.\d+)?)/i);
        if (underMatch) {
          extractedMaxPrice = Number(underMatch[1]);
          cleanedTerm = cleanedTerm.replace(underMatch[0], "").trim();
        }

        const aboveMatch = term.match(/(?:above|over|more\s+than)\s*(\d+(?:\.\d+)?)/i);
        if (aboveMatch) {
          extractedMinPrice = Number(aboveMatch[1]);
          cleanedTerm = cleanedTerm.replace(aboveMatch[0], "").trim();
        }

        const rangeMatch = term.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)/i);
        if (rangeMatch) {
          extractedMinPrice = Number(rangeMatch[1]);
          extractedMaxPrice = Number(rangeMatch[2]);
          cleanedTerm = cleanedTerm.replace(rangeMatch[0], "").trim();
        }

        if (extractedMaxPrice != null || extractedMinPrice != null) {
          const priceFilter = {};
          if (extractedMaxPrice != null) priceFilter.$lte = extractedMaxPrice;
          if (extractedMinPrice != null) priceFilter.$gte = extractedMinPrice;
          query.$and = query.$and || [];
          query.$and.push({
            $or: [{ price: priceFilter }, { salePrice: priceFilter }]
          });
        }

        const searchRegexForCat = new RegExp(categoryPattern(cleanedTerm || term), "i");
        let matchedCategoryIds = [];
        try {
          const matchedCats = await Category.find({
            name: searchRegexForCat,
            status: "active"
          }).select("_id parentId type").lean();
          if (matchedCats.length > 0) {
            matchedCategoryIds = matchedCats.map((c) => c._id);
            const subCats = await Category.find({
              parentId: { $in: matchedCategoryIds },
              status: "active"
            }).select("_id").lean();
            if (subCats.length > 0) {
              matchedCategoryIds = matchedCategoryIds.concat(subCats.map((s) => s._id));
            }
          }
        } catch (catErr) {
          console.error("Error matching categories for search:", catErr);
        }

        const effectiveTerm = cleanedTerm || term;
        const englishTerm = await translateToEnglish(effectiveTerm);
        const originalWords = effectiveTerm.split(/\s+/).filter(Boolean);
        const englishWords = englishTerm.split(/\s+/).filter(Boolean);
        const orClauses = [];
        rankTerms = [effectiveTerm, englishTerm];

        const buildFieldOr = (word) => {
          const loose = buildSearchRegexWithSynonyms(word, { spaced: true });
          return [
          { name: loose },
          { brand: loose },
          { tags: loose },
          // 1-2 letters would match almost every description
          ...(word.length >= 3 ? [{ description: buildSearchRegexWithSynonyms(word) }] : []),
          ...(matchedCategoryIds.length > 0
            ? [
                { categoryId: { $in: matchedCategoryIds } },
                { subcategoryId: { $in: matchedCategoryIds } },
                { headerId: { $in: matchedCategoryIds } }
              ]
            : [])
          ];
        };

        if (originalWords.length > 0) {
          orClauses.push({
            $and: originalWords.map((word) => ({ $or: buildFieldOr(word) }))
          });
        }

        if (englishWords.length > 0 && englishTerm.toLowerCase() !== effectiveTerm.toLowerCase()) {
          orClauses.push({
            $and: englishWords.map((word) => ({ $or: buildFieldOr(word) }))
          });
        }

        if (matchedCategoryIds.length > 0) {
          orClauses.push({
            $or: [
              { categoryId: { $in: matchedCategoryIds } },
              { subcategoryId: { $in: matchedCategoryIds } },
              { headerId: { $in: matchedCategoryIds } }
            ]
          });
        }

        if (orClauses.length > 1) {
          query.$and = query.$and || [];
          query.$and.push({ $or: orClauses });
        } else if (orClauses.length === 1) {
          query.$and = query.$and || [];
          query.$and.push(orClauses[0]);
        }
      }
    }

    // Support both field names for flexibility (backward compatibility)
    const finalHeaderId = header || headerId;
    const finalCategoryId = category || categoryId;
    const finalSubcategoryId = subcategory || subcategoryId;

    if (finalHeaderId && finalHeaderId !== "all") {
      try {
        const headerIdList = [String(finalHeaderId)];
        if (mongoose.Types.ObjectId.isValid(String(finalHeaderId))) {
          headerIdList.push(new mongoose.Types.ObjectId(String(finalHeaderId)));
        } else {
          const hDoc = await Category.findOne({
            type: "header",
            $or: [{ slug: String(finalHeaderId) }, { name: String(finalHeaderId) }]
          }).select("_id").lean();
          if (hDoc?._id) {
            headerIdList.push(hDoc._id, String(hDoc._id));
          }
        }

        const childCats = await Category.find({
          parentId: { $in: headerIdList },
          type: "category"
        }).select("_id").lean();
        const childCatIds = childCats.map((c) => c._id);
        const mixedChildCatIds = [
          ...childCatIds,
          ...childCatIds.map(String)
        ];

        const subCats = await Category.find({
          $or: [
            ...(mixedChildCatIds.length > 0 ? [{ parentId: { $in: mixedChildCatIds } }] : []),
            { headerId: { $in: headerIdList } }
          ],
          type: "subcategory"
        }).select("_id").lean();
        const subCatIds = subCats.map((s) => s._id);
        const mixedSubCatIds = [
          ...subCatIds,
          ...subCatIds.map(String)
        ];

        const headerOrClauses = [
          { headerId: { $in: headerIdList } },
          ...(mixedChildCatIds.length > 0 ? [{ categoryId: { $in: mixedChildCatIds } }] : []),
          ...(mixedSubCatIds.length > 0 ? [{ subcategoryId: { $in: mixedSubCatIds } }] : []),
        ];

        if (query.$or) {
          query.$and = query.$and || [];
          query.$and.push({ $or: query.$or });
          query.$and.push({ $or: headerOrClauses });
          delete query.$or;
        } else {
          query.$or = headerOrClauses;
        }
      } catch (err) {
        logger.error("Error filtering by headerId in getProducts: " + err.message);
        const headerIdList = [String(finalHeaderId)];
        if (mongoose.Types.ObjectId.isValid(String(finalHeaderId))) {
          headerIdList.push(new mongoose.Types.ObjectId(String(finalHeaderId)));
        }
        query.headerId = { $in: headerIdList };
      }
    }

    if (finalCategoryId && finalCategoryId !== "all") {
      try {
        const catIdList = [String(finalCategoryId)];
        if (mongoose.Types.ObjectId.isValid(String(finalCategoryId))) {
          catIdList.push(new mongoose.Types.ObjectId(String(finalCategoryId)));
        } else {
          const cDoc = await Category.findOne({
            $or: [{ slug: String(finalCategoryId) }, { name: String(finalCategoryId) }]
          }).select("_id type parentId").lean();
          if (cDoc?._id) {
            catIdList.push(cDoc._id, String(cDoc._id));
          }
        }

        const catDoc = await Category.findOne({
          _id: { $in: catIdList }
        }).select("type parentId").lean();

        if (catDoc?.type === "header") {
          const childCats = await Category.find({
            parentId: { $in: catIdList },
            type: "category"
          }).select("_id").lean();
          const childCatIds = childCats.map((c) => c._id);
          const mixedChildCatIds = [...childCatIds, ...childCatIds.map(String)];

          const subCats = await Category.find({
            $or: [
              ...(mixedChildCatIds.length > 0 ? [{ parentId: { $in: mixedChildCatIds } }] : []),
              { headerId: { $in: catIdList } }
            ],
            type: "subcategory"
          }).select("_id").lean();
          const subCatIds = subCats.map((s) => s._id);
          const mixedSubCatIds = [...subCatIds, ...subCatIds.map(String)];

          const catOrClauses = [
            { headerId: { $in: catIdList } },
            ...(mixedChildCatIds.length > 0 ? [{ categoryId: { $in: mixedChildCatIds } }] : []),
            ...(mixedSubCatIds.length > 0 ? [{ subcategoryId: { $in: mixedSubCatIds } }] : []),
          ];
          if (query.$or) {
            query.$and = query.$and || [];
            query.$and.push({ $or: query.$or });
            query.$and.push({ $or: catOrClauses });
            delete query.$or;
          } else {
            query.$or = catOrClauses;
          }
        } else if (catDoc?.type === "subcategory") {
          const catOr = [
            { subcategoryId: { $in: catIdList } },
            { categoryId: { $in: catIdList } }
          ];
          if (query.$or) {
            query.$and = query.$and || [];
            query.$and.push({ $or: query.$or });
            query.$and.push({ $or: catOr });
            delete query.$or;
          } else {
            query.$or = catOr;
          }
        } else {
          // main category
          const subCats = await Category.find({
            parentId: { $in: catIdList }
          }).select("_id").lean();
          const subCatIds = subCats.map((s) => s._id);
          const mixedSubCatIds = [...subCatIds, ...subCatIds.map(String)];
          const catOrClauses = [
            { categoryId: { $in: catIdList } },
            ...(mixedSubCatIds.length > 0 ? [{ subcategoryId: { $in: mixedSubCatIds } }] : []),
          ];
          if (query.$or) {
            query.$and = query.$and || [];
            query.$and.push({ $or: query.$or });
            query.$and.push({ $or: catOrClauses });
            delete query.$or;
          } else {
            query.$or = catOrClauses;
          }
        }
      } catch (err) {
        logger.error("Error filtering by categoryId in getProducts: " + err.message);
        const catIdList = [String(finalCategoryId)];
        if (mongoose.Types.ObjectId.isValid(String(finalCategoryId))) {
          catIdList.push(new mongoose.Types.ObjectId(String(finalCategoryId)));
        }
        query.categoryId = { $in: catIdList };
      }
    }

    if (finalSubcategoryId && finalSubcategoryId !== "all") {
      const subIdList = [String(finalSubcategoryId)];
      if (mongoose.Types.ObjectId.isValid(String(finalSubcategoryId))) {
        subIdList.push(new mongoose.Types.ObjectId(String(finalSubcategoryId)));
      }
      const subOr = [
        { subcategoryId: { $in: subIdList } },
        { categoryId: { $in: subIdList } }
      ];
      if (query.$or) {
        query.$and = query.$and || [];
        query.$and.push({ $or: query.$or });
        query.$and.push({ $or: subOr });
        delete query.$or;
      } else {
        query.$or = subOr;
      }
    }

    const requestedSellerIds = parseSellerIdFilters({ sellerId, sellerIds });
    const coords = parseCustomerCoordinates({ lat, lng });
    
    // For refurbished products, do not restrict by tight quick-commerce location radius
    // For general products, fallback to default coordinates if lat/lng are missing rather than returning 400 error
    const effectiveLat = coords.valid ? coords.lat : 22.7196;
    const effectiveLng = coords.valid ? coords.lng : 75.8577;

    // Curated home feeds and category views should show products reliably
    const isCuratedHomeFeed =
      featured === "true" ||
      newArrivals === "true" ||
      Boolean(search) ||
      req.query.allProducts === "true" ||
      req.query.random === "true" ||
      Boolean(headerId) ||
      Boolean(header);

    // Hybrid Commerce: Products are deliverable Pan-India via courier or locally via quick commerce pincodes.
    // Customer-seller GPS radius restriction removed completely.
    if (requestedSellerIds.length > 0) {
      const mixedSellerIds = [
        ...requestedSellerIds.map(String),
        ...requestedSellerIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id)),
      ];
      if (query.$or) {
        query.$and = query.$and || [];
        query.$and.push({ $or: query.$or });
        delete query.$or;
        query.$and.push({ sellerId: { $in: mixedSellerIds } });
      } else {
        query.sellerId = { $in: mixedSellerIds };
      }
    }

    if (categoryIds && typeof categoryIds === "string") {
      const ids = categoryIds
        .split(",")
        .map((id) => id.trim())
        .filter((id) => id && id !== "all");
      if (ids.length) query.categoryId = { $in: ids };
    }
    // Multiple sellers: sellerIds=id1,id2 (or single sellerId)
    if (!enforceRadius && !query.sellerId) {
      if (sellerIds && typeof sellerIds === "string") {
        const ids = sellerIds
          .split(",")
          .map((id) => id.trim())
          .filter((id) => id && id !== "all");
        if (ids.length) query.sellerId = { $in: ids };
      } else if (sellerId) {
        query.sellerId = sellerId;
      }
    }

    if (featured !== undefined) query.isFeatured = featured === "true";
    if (topDeal !== undefined) query.isTopDeal = topDeal === "true";
    if (isTopDeal !== undefined) query.isTopDeal = isTopDeal === "true";

    let finalQuery = { ...query };
    if (enforceRadius) {
      finalQuery.status = "active";
      finalQuery = { $and: [finalQuery, getApprovedOrLegacyFilter()] };
    } else {
      if (status && status !== "all") {
        finalQuery.status = status;
      }
      if (approvalStatus && String(approvalStatus).trim().toLowerCase() !== "all") {
        const moderationFilter = buildApprovalStatusFilter(approvalStatus);
        if (Object.keys(moderationFilter).length > 0) {
          finalQuery = { $and: [finalQuery, moderationFilter] };
        }
      }
    }

    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 24,
      maxLimit: 1000,
    });

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      "name-asc": { name: 1, createdAt: -1 },
      "name-desc": { name: -1, createdAt: -1 },
      "name_asc": { name: 1, createdAt: -1 },
      "name_desc": { name: -1, createdAt: -1 },
      "price-asc": { price: 1, createdAt: -1 },
      "price-desc": { price: -1, createdAt: -1 },
      "price_asc": { price: 1, createdAt: -1 },
      "price_desc": { price: -1, createdAt: -1 },
      "stock-asc": { stock: 1, createdAt: -1 },
      "stock-desc": { stock: -1, createdAt: -1 },
      "stock_asc": { stock: 1, createdAt: -1 },
      "stock_desc": { stock: -1, createdAt: -1 },
      discount: { isTopDeal: -1, createdAt: -1 },
    };
    const sortQuery = sortMap[String(sort || "newest").toLowerCase()] || sortMap.newest;
    // a customer's search: best match first instead of newest first
    const byRelevance = enforceRadius && rankTerms.length > 0 && String(sort || "").toLowerCase() === "relevance";

    const fetchFn = async () => {
      const baseSummaryQuery = { ...finalQuery };
      delete baseSummaryQuery.status;

      const listFields =
        "name slug description sku price salePrice stock brand brandId weight length breadth height shelfLife countryOfOrigin fssaiLicense mainImage galleryImages headerId categoryId subcategoryId sellerId status approvalStatus approvalRequestedAt approvalReviewedAt approvalReviewedBy approvalNote lastSubmittedByRole hiddenByAdmin isFeatured isTopDeal variants variantOptions draftReasons highlights conditionType refurbishedDetails createdAt deliveryMode isReturnable returnWindowDays returnPolicyNote";

      const readPage = async () => {
        if (!byRelevance) {
          // No .populate() — names resolved via cache-backed entityNameCache
          return Product.find(finalQuery).select(listFields).sort(sortQuery).skip(skip).limit(limit).lean();
        }
        // rank every match by its name and brand, then read only the products of the asked page
        const matches = await Product.find(finalQuery).select("name brand tags createdAt").lean();
        const ids = rankProducts(matches, rankTerms).slice(skip, skip + limit).map((p) => p._id);
        const docs = await Product.find({ _id: { $in: ids } }).select(listFields).lean();
        const byId = new Map(docs.map((d) => [String(d._id), d]));
        return ids.map((id) => byId.get(String(id))).filter(Boolean);
      };

      const [rawProducts, total, activeCount, lowStockCount, outOfStockCount] = await Promise.all([
        readPage(),
        Product.countDocuments(finalQuery),
        Product.countDocuments({ ...baseSummaryQuery, status: "active" }),
        Product.countDocuments({
          ...baseSummaryQuery,
          $expr: {
            $and: [
              {
                $gt: [
                  { $convert: { input: "$stock", to: "double", onError: 0, onNull: 0 } },
                  0,
                ],
              },
              {
                $lte: [
                  { $convert: { input: "$stock", to: "double", onError: 0, onNull: 0 } },
                  {
                    $let: {
                      vars: {
                        rawThreshold: {
                          $convert: { input: "$lowStockAlert", to: "double", onError: 0, onNull: 0 },
                        },
                      },
                      in: {
                        $cond: [{ $gt: ["$$rawThreshold", 0] }, "$$rawThreshold", 5],
                      },
                    },
                  },
                ],
              },
            ],
          },
        }),
        Product.countDocuments({ ...baseSummaryQuery, stock: 0 }),
      ]);

      // Collect unique category IDs (headerId, categoryId, subcategoryId) and seller IDs
      const categoryIdSet = new Set();
      const sellerIdSet = new Set();
      for (const p of rawProducts) {
        if (p.headerId) categoryIdSet.add(String(p.headerId));
        if (p.categoryId) categoryIdSet.add(String(p.categoryId));
        if (p.subcategoryId) categoryIdSet.add(String(p.subcategoryId));
        if (p.sellerId) sellerIdSet.add(String(p.sellerId));
      }

      // Resolve metadata in parallel via cache-backed service
      const [categoryEntries, sellerEntries] = await Promise.all([
        Promise.all(
          [...categoryIdSet].map(async (id) => [id, await resolveCategoryMeta(id)]),
        ),
        Promise.all(
          [...sellerIdSet].map(async (id) => [id, await resolveSellerMeta(id)]),
        ),
      ]);

      const catMap = Object.fromEntries(categoryEntries);
      const sellerMap = Object.fromEntries(sellerEntries);

      // "Visit the <Brand> Store" link: one query for the brands of this page (only brands that are switched on)
      const brandIdList = [...new Set(rawProducts.map((p) => (p.brandId ? String(p.brandId) : "")).filter(Boolean))];
      const brandDocs = brandIdList.length
        ? await Brand.find({ _id: { $in: brandIdList }, status: "active" }).select("name slug logo storeName").lean()
        : [];
      const brandMap = new Map(
        brandDocs.map((b) => [String(b._id), { name: b.name, slug: b.slug, logo: b.logo || "", storeName: b.storeName || b.name + " Store" }]),
      );

      // Enrich products to match the shape previously returned by .populate()
      const products = rawProducts.map((p) => {
        const hMeta = p.headerId ? catMap[String(p.headerId)] : null;
        const cMeta = p.categoryId ? catMap[String(p.categoryId)] : null;
        const sMeta = p.subcategoryId ? catMap[String(p.subcategoryId)] : null;
        const selMeta = p.sellerId ? sellerMap[String(p.sellerId)] : null;

        return {
          ...p,
          brandStore: p.brandId ? brandMap.get(String(p.brandId)) || null : null,
          headerId: p.headerId
            ? {
                _id: p.headerId,
                name: hMeta?.name ?? null,
                slug: hMeta?.slug ?? null,
                deliveryMode: hMeta?.deliveryMode ?? "both",
                catalogType: hMeta?.catalogType ?? null,
              }
            : null,
          categoryId: p.categoryId
            ? {
                _id: p.categoryId,
                name: cMeta?.name ?? null,
                slug: cMeta?.slug ?? null,
                deliveryMode: cMeta?.deliveryMode ?? "both",
                catalogType: cMeta?.catalogType ?? null,
              }
            : null,
          subcategoryId: p.subcategoryId
            ? {
                _id: p.subcategoryId,
                name: sMeta?.name ?? null,
                slug: sMeta?.slug ?? null,
                deliveryMode: sMeta?.deliveryMode ?? "both",
                catalogType: sMeta?.catalogType ?? null,
              }
            : null,
          sellerId: p.sellerId
            ? {
                _id: p.sellerId,
                shopName: selMeta?.shopName ?? null,
                slug: selMeta?.slug ?? null,
                pincode: selMeta?.pincode ?? null,
                city: selMeta?.city ?? null,
                state: selMeta?.state ?? null,
              }
            : null,
        };
      });

      return {
        items: normalizeProductListModeration(products),
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        summary: {
          total,
          active: activeCount,
          lowStock: lowStockCount,
          outOfStock: outOfStockCount,
        },
      };
    };

    const role = String(req.user?.role || "").toLowerCase();
    const shouldCache = (!role || (role !== "admin" && role !== "seller")) && conditionType !== "refurbished";

    const result = shouldCache
      ? await getOrSet(buildProductListKey(req.query), fetchFn, getTTL("productList"))
      : await fetchFn();

    return handleResponse(res, 200, "Products fetched successfully", result);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   GET SELLER PRODUCTS
================================ */
export const getSellerProducts = async (req, res) => {
  try {
    const sellerId = req.user.id;
    const {
      stockStatus,
      sort,
      approvalStatus,
      search,
      q,
      category,
      categoryId,
      status,
      minPrice,
      maxPrice,
    } = req.query;
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 20,
      maxLimit: 500,
    });

    const role = String(req.user?.role || "").toLowerCase();
    const baseSellerQuery = { sellerId, isDeleted: { $ne: true } };
    const andConditions = [{ ...baseSellerQuery }];

    if (stockStatus === "in") {
      andConditions.push({ stock: { $gt: 0 } });
    } else if (stockStatus === "out") {
      andConditions.push({ stock: 0 });
    } else if (stockStatus === "low") {
      andConditions.push({
        $expr: {
          $and: [
            {
              $gt: [
                {
                  $convert: {
                    input: "$stock",
                    to: "double",
                    onError: 0,
                    onNull: 0,
                  },
                },
                0,
              ],
            },
            {
              $lte: [
                {
                  $convert: {
                    input: "$stock",
                    to: "double",
                    onError: 0,
                    onNull: 0,
                  },
                },
                {
                  $let: {
                    vars: {
                      rawThreshold: {
                        $convert: {
                          input: "$lowStockAlert",
                          to: "double",
                          onError: 0,
                          onNull: 0,
                        },
                      },
                    },
                    in: {
                      $cond: [{ $gt: ["$$rawThreshold", 0] }, "$$rawThreshold", 5],
                    },
                  },
                },
              ],
            },
          ],
        },
      });
    }

    if (status && String(status).trim().toLowerCase() !== "all") {
      andConditions.push({ status: String(status).trim().toLowerCase() });
    }

    const searchTerm = (search || q || "").trim();
    if (searchTerm) {
      const escaped = searchTerm.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
      const searchRegex = new RegExp(escaped, "i");
      andConditions.push({
        $or: [
          { name: searchRegex },
          { sku: searchRegex },
          { slug: searchRegex },
          { "variants.sku": searchRegex },
        ],
      });
    }

    const targetCategory = categoryId || category;
    if (targetCategory && targetCategory !== "all" && mongoose.Types.ObjectId.isValid(targetCategory)) {
      const catObjId = new mongoose.Types.ObjectId(targetCategory);
      andConditions.push({
        $or: [
          { headerId: catObjId },
          { categoryId: catObjId },
          { subcategoryId: catObjId },
        ],
      });
    }

    const priceCondition = {};
    if (minPrice !== undefined && minPrice !== "" && !isNaN(Number(minPrice))) {
      priceCondition.$gte = Number(minPrice);
    }
    if (maxPrice !== undefined && maxPrice !== "" && !isNaN(Number(maxPrice))) {
      priceCondition.$lte = Number(maxPrice);
    }
    if (Object.keys(priceCondition).length > 0) {
      andConditions.push({
        $or: [
          { salePrice: priceCondition },
          { price: priceCondition },
        ],
      });
    }

    if (approvalStatus && String(approvalStatus).trim().toLowerCase() !== "all") {
      const approvalFilter = buildApprovalStatusFilter(approvalStatus);
      if (Object.keys(approvalFilter).length > 0) {
        andConditions.push(approvalFilter);
      }
    }

    const query = andConditions.length > 1 ? { $and: andConditions } : andConditions[0];

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      "name-asc": { name: 1, createdAt: -1 },
      "name-desc": { name: -1, createdAt: -1 },
      "price-asc": { price: 1, createdAt: -1 },
      "price-desc": { price: -1, createdAt: -1 },
      "stock-asc": { stock: 1, createdAt: -1 },
      "stock-desc": { stock: -1, createdAt: -1 },
    };
    const sortQuery = sortMap[String(sort || "newest").toLowerCase()] || sortMap.newest;

    const [
      products,
      total,
      totalAll,
      activeCount,
      lowStockCount,
      outOfStockCount,
      pendingCount,
      approvedCount,
      rejectedCount,
    ] = await Promise.all([
      Product.find(query)
        .select(
          "name slug description sku price salePrice stock lowStockAlert brand brandId weight length breadth height shelfLife countryOfOrigin fssaiLicense mainImage galleryImages headerId categoryId subcategoryId sellerId status approvalStatus approvalRequestedAt approvalReviewedAt approvalReviewedBy approvalNote lastSubmittedByRole hiddenByAdmin isFeatured isTopDeal variants variantOptions draftReasons highlights conditionType refurbishedDetails createdAt deliveryMode isReturnable returnWindowDays returnPolicyNote",
        )
        .populate("headerId", "name slug trustBadges")
        .populate("categoryId", "name slug trustBadges")
        .populate("subcategoryId", "name slug trustBadges")
        .populate("sellerId", "shopName")
        .sort(sortQuery)
        .skip(skip)
        .limit(limit)
        .lean(),
      Product.countDocuments(query),
      Product.countDocuments(baseSellerQuery),
      Product.countDocuments({ ...baseSellerQuery, status: "active" }),
      Product.countDocuments({
        ...baseSellerQuery,
        $expr: {
          $and: [
            {
              $gt: [
                {
                  $convert: {
                    input: "$stock",
                    to: "double",
                    onError: 0,
                    onNull: 0,
                  },
                },
                0,
              ],
            },
            {
              $lte: [
                {
                  $convert: {
                    input: "$stock",
                    to: "double",
                    onError: 0,
                    onNull: 0,
                  },
                },
                {
                  $let: {
                    vars: {
                      rawThreshold: {
                        $convert: {
                          input: "$lowStockAlert",
                          to: "double",
                          onError: 0,
                          onNull: 0,
                        },
                      },
                    },
                    in: {
                      $cond: [{ $gt: ["$$rawThreshold", 0] }, "$$rawThreshold", 5],
                    },
                  },
                },
              ],
            },
          ],
        },
      }),
      Product.countDocuments({ ...baseSellerQuery, stock: 0 }),
      Product.countDocuments({
        ...baseSellerQuery,
        approvalStatus: PRODUCT_APPROVAL_STATUS.PENDING,
      }),
      Product.countDocuments({
        ...baseSellerQuery,
        $and: [
          { ...baseSellerQuery },
          buildApprovalStatusFilter(PRODUCT_APPROVAL_STATUS.APPROVED),
        ],
      }),
      Product.countDocuments({
        ...baseSellerQuery,
        approvalStatus: PRODUCT_APPROVAL_STATUS.REJECTED,
      }),
    ]);

    return handleResponse(res, 200, "Seller products fetched", {
      items: normalizeProductListModeration(products),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      summary: {
        total: totalAll,
        active: activeCount,
        lowStock: lowStockCount,
        outOfStock: outOfStockCount,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
      },
    });
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   CREATE PRODUCT
================================ */
export const createProduct = async (req, res) => {
  try {
    const role = String(req.user?.role || "").toLowerCase();
    const productData = { ...req.body };
    stripRestrictedModerationFields(productData);

    if (role === "admin") {
      if (!productData.sellerId) {
        return handleResponse(res, 400, "sellerId is required for admin-created products");
      }
    } else {
      productData.sellerId = req.user.id;
    }

    // What the client may not decide (Top Deal / Featured are admin only), and the checks that need no upload.
    stripProtectedFields(productData, role);
    normalizeStatus(productData);
    if (!String(productData.name || "").trim()) {
      return handleResponse(res, 400, "Product name is required");
    }
    const checkedCategories = await resolveProductCategories({
      headerId: productData.headerId,
      categoryId: productData.categoryId,
      subcategoryId: productData.subcategoryId,
    });
    if (!checkedCategories.ok) {
      return handleResponse(res, 400, checkedCategories.message);
    }
    productData.headerId = checkedCategories.headerId;
    productData.categoryId = checkedCategories.categoryId;
    productData.subcategoryId = checkedCategories.subcategoryId;
    // The brand must be one of the Brand master made for this header (a mobile always needs one)
    const { formType, customForm } = await headerFormOf(productData.headerId);
    await applyBrandRules(productData, { headerId: productData.headerId, formType });
    if (!hasMatrixInput(productData)) {
      // Size/Color products get their price and stock from the combinations (checked again below)
      const earlyVariants = parseJsonIfString(productData.variants);
      const earlyPriceError = validatePricing({ ...productData, variants: Array.isArray(earlyVariants) ? earlyVariants : undefined });
      if (earlyPriceError) return handleResponse(res, 400, earlyPriceError);
    }
    // parcel weight / box size: written wrong = refused; left empty = the product waits as a draft (see below)
    const parcelInputError = checkParcelInput(productData);
    if (parcelInputError) return handleResponse(res, 400, parcelInputError);

    // Handle multipart files (mainImage, image, galleryImages, and variantImage_*)
    const files = req.files || [];
    const variantImagesMap = {};
    // the seller ticked one NEW variant photo to be the front photo (home / product list): its field name
    const frontPhotoField = String(productData.mainPhotoField || "").trim();
    delete productData.mainPhotoField;
    let frontPhotoUrl = null;
    let uploadedMainImage = null;
    let uploadFailed = false;
    const uploadedGalleryImages = [];

    if (files.length > 0) {
      for (const file of files) {
        try {
          if (file.fieldname.startsWith("variantImage_")) {
            // expected format: variantImage_{variantIndex}_{imageIndex} or variantImage_{variantIndex}
            const parts = file.fieldname.split("_");
            const vIndex = parts[1];
            
            const url = await uploadToCloudinary(file.buffer, "products/variants", {
              mimeType: file.mimetype,
              resourceType: "image",
              originalName: file.originalname,
            });
            
            if (!variantImagesMap[vIndex]) {
              variantImagesMap[vIndex] = [];
            }
            variantImagesMap[vIndex].push(url);
            if (frontPhotoField && file.fieldname === frontPhotoField) frontPhotoUrl = url;
          } else if (file.fieldname === "mainImage" || file.fieldname === "image" || file.fieldname === "mainImageFile") {
            uploadedMainImage = await uploadToCloudinary(file.buffer, "products", {
              mimeType: file.mimetype,
              resourceType: "image",
              originalName: file.originalname,
            });
          } else if (file.fieldname === "galleryImages" || file.fieldname.startsWith("galleryImage_") || file.fieldname === "galleryFiles") {
            const url = await uploadToCloudinary(file.buffer, "products/gallery", {
              mimeType: file.mimetype,
              resourceType: "image",
              originalName: file.originalname,
            });
            uploadedGalleryImages.push(url);
          }
        } catch (err) {
          uploadFailed = true;
          logger.error("Cloudinary upload failed", {
            scope: "createProduct",
            error: err,
          });
        }
      }
    }

    if (uploadedMainImage) {
      productData.mainImage = uploadedMainImage;
    }
    // a ticked variant photo becomes the front photo (an uploaded main image file still wins)
    if (frontPhotoUrl && !uploadedMainImage) {
      productData.mainImage = frontPhotoUrl;
    }
    if (uploadedGalleryImages.length > 0) {
      productData.galleryImages = [
        ...(Array.isArray(productData.galleryImages) ? productData.galleryImages : []),
        ...uploadedGalleryImages,
      ];
    }

    // Parse JSON fields if they come as strings from FormData
    if (typeof productData.variants === "string") {
      try {
        productData.variants = JSON.parse(productData.variants);
      } catch (e) {
        logger.error("Failed to parse variants JSON", {
          scope: "createProduct",
          error: e,
        });
        productData.variants = [];
      }
    }

    if (Array.isArray(productData.variants)) {
      const matrixMode = hasMatrixInput(productData);
      productData.variants = productData.variants.map((v, idx) => {
        if (matrixMode && variantImagesMap[idx] && variantImagesMap[idx].length > 0) {
          v.images = mergeUploadedImages(v, variantImagesMap[idx]);
        } else if (variantImagesMap[idx] && variantImagesMap[idx].length > 0) {
          v.images = variantImagesMap[idx];
        } else if (typeof v.image === "string" && v.image && (!v.images || v.images.length === 0)) {
          v.images = [v.image];
        } else if (!Array.isArray(v.images)) {
          v.images = [];
        }

        // Auto-populate product-level mainImage and galleryImages from the first variant if not explicitly uploaded
        if (idx === 0 && v.images.length > 0 && !productData.mainImage) {
          productData.mainImage = v.images[0];
          if (v.images.length > 1 && (!productData.galleryImages || productData.galleryImages.length === 0)) {
            productData.galleryImages = v.images.slice(1);
          }
        }
        return v;
      });
    }

    if (typeof productData.tags === "string" && productData.tags.startsWith("[")) {
      try {
        productData.tags = JSON.parse(productData.tags);
      } catch (e) {
        // Not JSON, keep as is
      }
    }
    if (typeof productData.highlights === "string") {
      try {
        productData.highlights = JSON.parse(productData.highlights);
      } catch (e) {
        // Not JSON
      }
    }
    if (typeof productData.refurbishedDetails === "string") {
      try {
        productData.refurbishedDetails = JSON.parse(productData.refurbishedDetails);
      } catch (e) {
        // Not JSON
      }
    }
    if (typeof productData.specifications === "string") {
      try {
        productData.specifications = JSON.parse(productData.specifications);
      } catch (e) {
        // Not JSON
      }
    }
    if (Array.isArray(productData.specifications)) {
      productData.specifications = productData.specifications
        .filter((item) => item && (item.key || item.value))
        .map((item) => ({
          key: String(item.key || "").trim(),
          value: String(item.value || "").trim(),
        }));
    } else if (productData.specifications && typeof productData.specifications === "object") {
      productData.specifications = Object.entries(productData.specifications).map(([k, v]) => ({
        key: String(k || "").trim(),
        value: String(v || "").trim(),
      }));
    }

    if (typeof productData.dynamicAttributes === "string") {
      try {
        productData.dynamicAttributes = JSON.parse(productData.dynamicAttributes);
      } catch (e) {
        // Not JSON
      }
    }
    if (Array.isArray(productData.dynamicAttributes)) {
      productData.dynamicAttributes = productData.dynamicAttributes
        .filter((item) => item && (item.name || item.value))
        .map((item) => ({
          attributeId: item.attributeId || null,
          name: String(item.name || "").trim(),
          value: String(item.value || "").trim(),
        }));
    }

    // The page address: made from the name, a number is added when someone already has it
    productData.slug = await uniqueSlug(
      productData.slug && String(productData.slug).trim() !== "" ? productData.slug : productData.name,
    );

    productData.description =
      typeof productData.description === "string"
        ? productData.description.trim()
        : productData.description || "";

    // Normalize subcategoryId: if empty/invalid ObjectId, set to null so Mongoose schema accepts it
    if (!productData.subcategoryId || !mongoose.Types.ObjectId.isValid(String(productData.subcategoryId))) {
      productData.subcategoryId = null;
    } else {
      productData.subcategoryId = new mongoose.Types.ObjectId(String(productData.subcategoryId));
      if (!productData.categoryId || !productData.headerId) {
        const subCat = await Category.findById(productData.subcategoryId).select("parentId type").lean();
        if (subCat && subCat.parentId) {
          if (!productData.categoryId) productData.categoryId = subCat.parentId;
          if (!productData.headerId) {
            const parentCat = await Category.findById(subCat.parentId).select("parentId type").lean();
            if (parentCat && parentCat.parentId) {
              productData.headerId = parentCat.parentId;
            }
          }
        }
      }
    }

    if (productData.categoryId && mongoose.Types.ObjectId.isValid(String(productData.categoryId))) {
      productData.categoryId = new mongoose.Types.ObjectId(String(productData.categoryId));
      if (!productData.headerId) {
        const cat = await Category.findById(productData.categoryId).select("parentId type").lean();
        if (cat && cat.parentId) {
          productData.headerId = cat.parentId;
        }
      }
    }
    if (productData.headerId && mongoose.Types.ObjectId.isValid(String(productData.headerId))) {
      productData.headerId = new mongoose.Types.ObjectId(String(productData.headerId));
    }
    if (productData.sellerId && mongoose.Types.ObjectId.isValid(String(productData.sellerId))) {
      productData.sellerId = new mongoose.Types.ObjectId(String(productData.sellerId));
    }

    // SKU: unique inside this seller. Empty (or an automatic one that is taken) becomes the next free one.
    productData.sku = await resolveSellerSku({
      sellerId: productData.sellerId,
      sku: productData.sku,
      name: productData.name,
    });

    applyMediaFields(productData);

    // Handle tags if string
    if (typeof productData.tags === "string") {
      productData.tags = productData.tags.split(",").map((tag) => tag.trim());
    }

    // Food is not taken back: a new grocery product is not returnable unless the seller said so
    if (formType === "grocery" && productData.isReturnable === undefined) productData.isReturnable = false;
    if (productData.isReturnable !== undefined) {
      productData.isReturnable = productData.isReturnable === true || productData.isReturnable === "true" || productData.isReturnable === 1 || productData.isReturnable === "1";
    }
    if (productData.returnWindowDays !== undefined) {
      const days = Number(productData.returnWindowDays);
      productData.returnWindowDays = !isNaN(days) && days >= 0 ? days : 7;
    }
    if (productData.returnPolicyNote !== undefined) {
      productData.returnPolicyNote = String(productData.returnPolicyNote || "").trim();
    }

    if (Array.isArray(productData.variants)) {
      productData.variants = productData.variants.map((variant, idx) => ({
        ...variant,
        sku:
          variant?.sku && String(variant.sku).trim()
            ? variant.sku
            : makeProductSku(productData.name, idx + 1),
      }));
    }
    try {
      applyVariantMatrix(productData, new Set(Object.keys(variantImagesMap).map(Number)));
    } catch (matrixErr) {
      if (matrixErr.name === "VariantMatrixError") return handleResponse(res, 400, matrixErr.message);
      throw matrixErr;
    }

    // A mobile header: RAM / Storage / Colour variants with both prices, the key details, refurbished condition
    if (formType === "mobile") {
      if (productData.conditionType !== "refurbished") productData.conditionType = "new";
      cleanRefurbishedDetails(productData);
      checkMobileProduct(productData);
    }

    // A grocery header: pack sizes (500 g, 1 kg ...) with both prices and stock; always a "new" product
    if (formType === "grocery") {
      productData.conditionType = "new";
      checkGroceryProduct(productData);
    }

    // A header with a form built by the admin: its detail fields and variant options must be filled
    if (formType === "custom") {
      productData.conditionType = "new";
      checkCustomProduct(productData, customForm);
    }

    // Final price / stock check (also covers the Size/Color combinations)
    const finalPriceError = validatePricing(productData);
    if (finalPriceError) {
      return handleResponse(res, 400, finalPriceError);
    }
    coercePricing(productData);

    // No photo at all (main, gallery or any variant photo), or no parcel weight / box size: saved as a draft,
    // hidden from customers until they are added
    const missingForPublic = computeDraftReasons(productData);
    productData.draftReasons = missingForPublic;
    const savedAsDraft = missingForPublic.length > 0;
    if (savedAsDraft) {
      productData.status = "inactive";
    }

    let moderationUpdate = {};
    let successMessage = savedAsDraft
      ? draftSavedMessage(missingForPublic, { uploadFailed })
      : "Product created successfully";

    if (role === "admin") {
      moderationUpdate = buildAdminApprovedModerationUpdate(req.user?.id || null);
    } else {
      moderationUpdate = buildSellerApprovedModerationUpdate();
    }
    Object.assign(productData, moderationUpdate);
    productData.announcePending = !isOnSale(productData);

    // (two people saving at the same second can pick the same slug / SKU: try again with the next free one)
    let product;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        product = await Product.create(productData);
        break;
      } catch (createError) {
        if (createError?.code !== 11000 || attempt === 11) throw createError;
        const clash = Object.keys(createError.keyPattern || {});
        if (clash.includes("slug")) {
          productData.slug = await uniqueSlug(productData.name);
        } else if (clash.includes("sku")) {
          productData.sku = await resolveSellerSku({ sellerId: productData.sellerId, sku: productData.sku, name: productData.name });
        } else {
          throw createError;
        }
      }
    }

    if (product && product._id) {
      // Enqueue search indexing asynchronously
      await enqueueProductIndex(product._id.toString());
      await invalidate(`cache:catalog:product:${product._id.toString()}`);
      await announceCreatedProduct(product);
    }

    try {
      await invalidate(buildKey("catalog", "productList", "*"));
      await invalidate(buildKey("catalog", "categories", "*"));
    } catch (cacheErr) {
      logger.error("Cache invalidation error", {
        scope: "createProduct",
        error: cacheErr,
      });
    }

    return handleResponse(
      res,
      201,
      successMessage,
      normalizeProductDocumentModeration(product?.toObject?.() || product),
    );
  } catch (error) {
    logger.error("Create Product Error", { scope: "createProduct", error });
    if (error instanceof ProductRuleError) {
      return handleResponse(res, error.status, error.message);
    }
    if (error.code === 11000) {
      return handleResponse(res, 400, "A product with the same name or SKU is being saved right now. Please try again.");
    }
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

const ADMIN_NO_EDIT_MESSAGE = "A product belongs to its seller. The admin can not edit or delete it: use Hide / Show.";
const HIDDEN_BY_ADMIN_MESSAGE = "The admin has hidden this product, so it can not be made Active. Please contact the admin.";

/* ===============================
   HIDE / SHOW (admin only)
   Hide = customers can not see or buy it; the seller's data stays as it was. Show = back on sale.
================================ */
export const setProductHidden = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return handleResponse(res, 400, "Valid product ID is required");
    }
    const hide = req.body?.hidden === true || String(req.body?.hidden).toLowerCase() === "true";
    const product = await Product.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!product) return handleResponse(res, 404, "Product not found");

    let update;
    if (hide) {
      update = { status: "inactive", hiddenByAdmin: true, hiddenByAdminAt: new Date() };
    } else {
      if (!product.hiddenByAdmin) {
        return handleResponse(res, 400, "This product is not hidden by the admin.");
      }
      // back on sale only if it can be public (photo + parcel size); otherwise it stays a draft of the seller
      const missing = computeDraftReasons(product.toObject());
      update = { hiddenByAdmin: false, hiddenByAdminAt: null, status: missing.length === 0 ? "active" : "inactive" };
    }
    const saved = await Product.findByIdAndUpdate(id, { $set: update }, { new: true });
    await announceIfNowOnSale(saved);

    await enqueueProductIndex(id);
    await invalidate(buildKey("catalog", "product", id));
    try {
      await invalidate(buildKey("catalog", "productList", "*"));
      await invalidate(buildKey("catalog", "categories", "*"));
    } catch (cacheErr) {
      logger.error("Cache invalidation error", { scope: "setProductHidden", error: cacheErr });
    }

    const stillDraft = !hide && saved.status !== "active";
    return handleResponse(
      res,
      200,
      hide
        ? "Product hidden. Customers can not see it now."
        : stillDraft
          ? "Product is no longer hidden, but it stays off sale because the seller has not added a photo or parcel size yet."
          : "Product is visible to customers again.",
      normalizeProductDocumentModeration(saved?.toObject?.() || saved),
    );
  } catch (error) {
    logger.error("Hide/Show Product Error", { scope: "setProductHidden", error });
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   UPDATE PRODUCT
================================ */
export const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const sellerId = req.user.id;
    const role = String(req.user.role || "").toLowerCase();
    const productData = { ...req.body };
    stripRestrictedModerationFields(productData);
    if (Object.prototype.hasOwnProperty.call(productData, "sellerId")) {
      delete productData.sellerId;
    }

    // A product belongs to its seller: the admin can only Hide / Show it (PATCH /products/:id/visibility)
    if (role === "admin") {
      return handleResponse(res, 403, ADMIN_NO_EDIT_MESSAGE);
    }
    const query = { _id: id, sellerId };
    const product = await Product.findOne(query);

    if (!product) {
      return handleResponse(res, 404, "Product not found or unauthorized");
    }

    // What the client may not decide, and the checks that need no upload.
    stripProtectedFields(productData, role);
    normalizeStatus(productData);
    // the admin hid this product: the seller can not turn it back on, only the admin can
    if (product.hiddenByAdmin && String(productData.status ?? product.status) === "active") {
      return handleResponse(res, 403, HIDDEN_BY_ADMIN_MESSAGE);
    }
    const categoryFieldsSent = ["headerId", "categoryId", "subcategoryId"].some((k) => productData[k] !== undefined);
    if (categoryFieldsSent) {
      const wanted = {
        headerId: productData.headerId ?? product.headerId,
        categoryId: productData.categoryId ?? product.categoryId,
        subcategoryId: productData.subcategoryId !== undefined ? (productData.subcategoryId || null) : product.subcategoryId,
      };
      const same =
        String(wanted.headerId || "") === String(product.headerId || "") &&
        String(wanted.categoryId || "") === String(product.categoryId || "") &&
        String(wanted.subcategoryId || "") === String(product.subcategoryId || "");
      if (same) {
        // unchanged: leave the saved categories exactly as they are (even if a category was switched off later)
        delete productData.headerId;
        delete productData.categoryId;
        delete productData.subcategoryId;
      } else {
        const checkedCategories = await resolveProductCategories(wanted);
        if (!checkedCategories.ok) {
          return handleResponse(res, 400, checkedCategories.message);
        }
        productData.headerId = checkedCategories.headerId;
        productData.categoryId = checkedCategories.categoryId;
        productData.subcategoryId = checkedCategories.subcategoryId;
      }
    }
    const savedProduct = product.toObject();
    const effectiveHeaderId = productData.headerId || product.headerId;
    const { formType, customForm } = await headerFormOf(effectiveHeaderId);
    await applyBrandRules(productData, { headerId: effectiveHeaderId, formType, current: savedProduct });
    if (!hasMatrixInput(productData)) {
      const earlyVariants = parseJsonIfString(productData.variants);
      const earlyPriceError = validatePricing(
        { ...productData, variants: Array.isArray(earlyVariants) ? earlyVariants : undefined },
        { current: product },
      );
      if (earlyPriceError) return handleResponse(res, 400, earlyPriceError);
    }
    const parcelInputError = checkParcelInput(productData);
    if (parcelInputError) return handleResponse(res, 400, parcelInputError);

    // Handle multipart files (mainImage, image, galleryImages, and variantImage_*)
    const files = req.files || [];
    const variantImagesMap = {};
    // the seller ticked one NEW variant photo to be the front photo (home / product list): its field name
    const frontPhotoField = String(productData.mainPhotoField || "").trim();
    delete productData.mainPhotoField;
    let frontPhotoUrl = null;
    let uploadedMainImage = null;
    const uploadedGalleryImages = [];

    if (files.length > 0) {
      for (const file of files) {
        try {
          if (file.fieldname.startsWith("variantImage_")) {
            // expected format: variantImage_{variantIndex}_{imageIndex} or variantImage_{variantIndex}
            const parts = file.fieldname.split("_");
            const vIndex = parts[1];
            
            const url = await uploadToCloudinary(file.buffer, "products/variants", {
              mimeType: file.mimetype,
              resourceType: "image",
              originalName: file.originalname,
            });
            
            if (!variantImagesMap[vIndex]) {
              variantImagesMap[vIndex] = [];
            }
            variantImagesMap[vIndex].push(url);
            if (frontPhotoField && file.fieldname === frontPhotoField) frontPhotoUrl = url;
          } else if (file.fieldname === "mainImage" || file.fieldname === "image" || file.fieldname === "mainImageFile") {
            uploadedMainImage = await uploadToCloudinary(file.buffer, "products", {
              mimeType: file.mimetype,
              resourceType: "image",
              originalName: file.originalname,
            });
          } else if (file.fieldname === "galleryImages" || file.fieldname.startsWith("galleryImage_") || file.fieldname === "galleryFiles") {
            const url = await uploadToCloudinary(file.buffer, "products/gallery", {
              mimeType: file.mimetype,
              resourceType: "image",
              originalName: file.originalname,
            });
            uploadedGalleryImages.push(url);
          }
        } catch (err) {
          logger.error("Cloudinary upload failed during update", {
            scope: "updateProduct",
            error: err,
          });
        }
      }
    }

    if (uploadedMainImage) {
      productData.mainImage = uploadedMainImage;
    }
    // a ticked variant photo becomes the front photo (an uploaded main image file still wins)
    if (frontPhotoUrl && !uploadedMainImage) {
      productData.mainImage = frontPhotoUrl;
    }
    if (uploadedGalleryImages.length > 0) {
      productData.galleryImages = [
        ...(Array.isArray(productData.galleryImages) ? productData.galleryImages : (product.galleryImages || [])),
        ...uploadedGalleryImages,
      ];
    }

    // Parse JSON fields
    if (typeof productData.variants === "string") {
      try {
        productData.variants = JSON.parse(productData.variants);
      } catch (e) {
        logger.error("Failed to parse variants JSON during update", {
          scope: "updateProduct",
          error: e,
        });
        productData.variants = product.variants || [];
      }
    }

    if (Array.isArray(productData.variants)) {
      const matrixMode = hasMatrixInput(productData);
      productData.variants = productData.variants.map((v, idx) => {
        // If new images were uploaded for this variant, update them
        if (matrixMode && variantImagesMap[idx] && variantImagesMap[idx].length > 0) {
          v.images = mergeUploadedImages(v, variantImagesMap[idx]);
        } else if (variantImagesMap[idx] && variantImagesMap[idx].length > 0) {
          v.images = variantImagesMap[idx];
        } else if (typeof v.image === "string" && v.image && (!v.images || v.images.length === 0)) {
          v.images = [v.image];
        } else if (!Array.isArray(v.images)) {
          // preserve existing variant images if available
          v.images = product.variants?.[idx]?.images || [];
        }
        
        // Auto-populate product-level mainImage and galleryImages from first variant if not already present
        if (idx === 0 && Array.isArray(v.images) && v.images.length > 0 && !productData.mainImage) {
          productData.mainImage = v.images[0];
          if (v.images.length > 1 && (!productData.galleryImages || productData.galleryImages.length === 0)) {
            productData.galleryImages = v.images.slice(1);
          }
        }
        
        return v;
      });
    }

    if (typeof productData.tags === "string" && productData.tags.startsWith("[")) {
      try {
        productData.tags = JSON.parse(productData.tags);
      } catch (e) {
        // Not JSON, keep as is
      }
    }
    if (typeof productData.highlights === "string") {
      try {
        productData.highlights = JSON.parse(productData.highlights);
      } catch (e) {
        // Not JSON
      }
    }
    if (typeof productData.refurbishedDetails === "string") {
      try {
        productData.refurbishedDetails = JSON.parse(productData.refurbishedDetails);
      } catch (e) {
        // Not JSON
      }
    }
    if (typeof productData.specifications === "string") {
      try {
        productData.specifications = JSON.parse(productData.specifications);
      } catch (e) {
        // Not JSON
      }
    }
    if (Array.isArray(productData.specifications)) {
      productData.specifications = productData.specifications
        .filter((item) => item && (item.key || item.value))
        .map((item) => ({
          key: String(item.key || "").trim(),
          value: String(item.value || "").trim(),
        }));
    } else if (productData.specifications && typeof productData.specifications === "object") {
      productData.specifications = Object.entries(productData.specifications).map(([k, v]) => ({
        key: String(k || "").trim(),
        value: String(v || "").trim(),
      }));
    }

    if (typeof productData.dynamicAttributes === "string") {
      try {
        productData.dynamicAttributes = JSON.parse(productData.dynamicAttributes);
      } catch (e) {
        // Not JSON
      }
    }
    if (Array.isArray(productData.dynamicAttributes)) {
      productData.dynamicAttributes = productData.dynamicAttributes
        .filter((item) => item && (item.name || item.value))
        .map((item) => ({
          attributeId: item.attributeId || null,
          name: String(item.name || "").trim(),
          value: String(item.value || "").trim(),
        }));
    }

    if (productData.name) {
      const wantedSlugSource =
        productData.slug && String(productData.slug).trim() !== "" ? productData.slug : productData.name;
      // an unchanged address stays; a new one gets a number when somebody else has it
      productData.slug =
        slugify(wantedSlugSource) === product.slug ? product.slug : await uniqueSlug(wantedSlugSource, product._id);
    }

    if (productData.description !== undefined) {
      productData.description =
        typeof productData.description === "string"
          ? productData.description.trim()
          : productData.description || "";
    }

    // Normalize subcategoryId: if provided but empty/invalid ObjectId, set to null
    if (productData.subcategoryId !== undefined) {
      if (!productData.subcategoryId || !mongoose.Types.ObjectId.isValid(String(productData.subcategoryId))) {
        productData.subcategoryId = null;
      } else {
        productData.subcategoryId = new mongoose.Types.ObjectId(String(productData.subcategoryId));
        if (!productData.categoryId) {
          const subCat = await Category.findById(productData.subcategoryId).select("parentId type").lean();
          if (subCat && subCat.parentId) {
            productData.categoryId = subCat.parentId;
            if (!productData.headerId) {
              const parentCat = await Category.findById(subCat.parentId).select("parentId type").lean();
              if (parentCat && parentCat.parentId) {
                productData.headerId = parentCat.parentId;
              }
            }
          }
        }
      }
    }

    if (productData.categoryId && mongoose.Types.ObjectId.isValid(String(productData.categoryId))) {
      productData.categoryId = new mongoose.Types.ObjectId(String(productData.categoryId));
      if (!productData.headerId) {
        const cat = await Category.findById(productData.categoryId).select("parentId type").lean();
        if (cat && cat.parentId) {
          productData.headerId = cat.parentId;
        }
      }
    }
    if (productData.headerId && mongoose.Types.ObjectId.isValid(String(productData.headerId))) {
      productData.headerId = new mongoose.Types.ObjectId(String(productData.headerId));
    }

    const skuBaseName = productData.name || product.name;
    const sentSku = String(productData.sku || "").trim();
    if (sentSku && sentSku === String(product.sku || "")) {
      productData.sku = sentSku; // unchanged
    } else if (!sentSku && product.sku) {
      productData.sku = product.sku;
    } else {
      // a new / empty SKU: unique inside this seller
      productData.sku = await resolveSellerSku({
        sellerId: product.sellerId,
        sku: sentSku,
        name: skuBaseName,
        excludeId: product._id,
      });
    }
    if (productData.mainImage === undefined && product.mainImage) {
      productData.mainImage = product.mainImage;
    }

    applyMediaFields(productData);

    if (typeof productData.tags === "string") {
      productData.tags = productData.tags.split(",").map((tag) => tag.trim());
    }

    if (productData.isReturnable !== undefined) {
      productData.isReturnable = productData.isReturnable === true || productData.isReturnable === "true" || productData.isReturnable === 1 || productData.isReturnable === "1";
    }
    if (productData.returnWindowDays !== undefined) {
      const days = Number(productData.returnWindowDays);
      productData.returnWindowDays = !isNaN(days) && days >= 0 ? days : 7;
    }
    if (productData.returnPolicyNote !== undefined) {
      productData.returnPolicyNote = String(productData.returnPolicyNote || "").trim();
    }

    if (typeof productData.variants === "string") {
      try {
        productData.variants = JSON.parse(productData.variants);
      } catch (e) {
        // keep existing if invalid?
      }
    }

    if (Array.isArray(productData.variants)) {
      productData.variants = productData.variants.map((variant, idx) => ({
        ...variant,
        sku:
          variant?.sku && String(variant.sku).trim()
            ? variant.sku
            : makeProductSku(skuBaseName, idx + 1),
      }));
    }
    try {
      applyVariantMatrix(productData, new Set(Object.keys(variantImagesMap).map(Number)));
    } catch (matrixErr) {
      if (matrixErr.name === "VariantMatrixError") return handleResponse(res, 400, matrixErr.message);
      throw matrixErr;
    }

    // A mobile header: checked whenever the save touches what makes a mobile (variants, details, condition, brand, header)
    if (formType === "mobile") {
      const touchesMobile = ["variantOptions", "variants", "specifications", "conditionType", "refurbishedDetails", "brandId", "headerId"].some(
        (k) => productData[k] !== undefined,
      );
      if (touchesMobile) {
        if (productData.conditionType !== undefined && productData.conditionType !== "refurbished") productData.conditionType = "new";
        cleanRefurbishedDetails(productData);
        checkMobileProduct({
          variantOptions: productData.variantOptions ?? savedProduct.variantOptions,
          variants: productData.variants ?? savedProduct.variants,
          specifications: productData.specifications ?? savedProduct.specifications,
          conditionType: productData.conditionType ?? savedProduct.conditionType,
          refurbishedDetails: productData.refurbishedDetails ?? savedProduct.refurbishedDetails,
        });
      }
    }

    // A grocery header: checked whenever the save touches the pack sizes or the header
    if (formType === "grocery") {
      const touchesGrocery = ["variantOptions", "variants", "headerId"].some((k) => productData[k] !== undefined);
      if (touchesGrocery) {
        productData.conditionType = "new";
        checkGroceryProduct({
          variantOptions: productData.variantOptions ?? savedProduct.variantOptions,
          variants: productData.variants ?? savedProduct.variants,
        });
      }
    }

    // A header with a form built by the admin: checked whenever the save touches its details, variants or the header
    if (formType === "custom") {
      const touchesCustom = ["variantOptions", "variants", "specifications", "headerId"].some((k) => productData[k] !== undefined);
      if (touchesCustom) {
        productData.conditionType = "new";
        checkCustomProduct(
          {
            variantOptions: productData.variantOptions ?? savedProduct.variantOptions,
            variants: productData.variants ?? savedProduct.variants,
            specifications: productData.specifications ?? savedProduct.specifications,
          },
          customForm,
        );
      }
    }

    // Final price / stock check (also covers the Size/Color combinations)
    const finalPriceError = validatePricing(productData, { current: product });
    if (finalPriceError) {
      return handleResponse(res, 400, finalPriceError);
    }
    coercePricing(productData);

    // Public needs at least one photo (main, gallery or a variant photo) and the parcel weight + box size
    const afterSave = {
      mainImage: productData.mainImage ?? product.mainImage,
      galleryImages: productData.galleryImages ?? product.galleryImages,
      variants: productData.variants ?? product.variants,
      weight: productData.weight ?? product.weight,
      length: productData.length ?? product.length,
      breadth: productData.breadth ?? product.breadth,
      height: productData.height ?? product.height,
    };
    const cannotGoPublic = publishBlockReasons({
      after: afterSave,
      afterStatus: String(productData.status ?? product.status),
      before: product,
    });
    if (cannotGoPublic.length > 0) {
      return handleResponse(res, 400, publishBlockedMessage(cannotGoPublic));
    }

    let moderationUpdate = {};
    let successMessage = "Product updated successfully";

    if (role === "admin") {
      moderationUpdate = buildAdminApprovedModerationUpdate(req.user?.id || null);
    } else {
      moderationUpdate = buildSellerApprovedModerationUpdate();
    }
    Object.assign(productData, moderationUpdate);

    // A draft made by bulk upload stays hidden until it has a photo and a parcel size.
    if (Array.isArray(product.draftReasons) && product.draftReasons.length > 0) {
      const after = {
        mainImage: productData.mainImage ?? product.mainImage,
        galleryImages: productData.galleryImages ?? product.galleryImages,
        variants: productData.variants ?? product.variants,
        weight: productData.weight ?? product.weight,
        length: productData.length ?? product.length,
        breadth: productData.breadth ?? product.breadth,
        height: productData.height ?? product.height,
      };
      const remaining = computeDraftReasons(after);
      const wantsActive = String(productData.status ?? product.status) === "active";
      if (wantsActive && remaining.length > 0) {
        return handleResponse(res, 400, publishBlockedMessage(remaining));
      }
      productData.draftReasons = remaining;
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      { $set: productData },
      { new: true, runValidators: true },
    );

    // Enqueue search indexing asynchronously
    await enqueueProductIndex(id);
    await invalidate(buildKey("catalog", "product", id));
    await announceIfNowOnSale(updatedProduct);

    try {
      await invalidate(buildKey("catalog", "productList", "*"));
      await invalidate(buildKey("catalog", "categories", "*"));
    } catch (cacheErr) {
      logger.error("Cache invalidation error", {
        scope: "updateProduct",
        error: cacheErr,
      });
    }

    return handleResponse(
      res,
      200,
      successMessage,
      normalizeProductDocumentModeration(updatedProduct?.toObject?.() || updatedProduct),
    );
  } catch (error) {
    logger.error("Update Product Error", { scope: "updateProduct", error });
    if (error instanceof ProductRuleError) {
      return handleResponse(res, error.status, error.message);
    }
    if (error.name === "ValidationError") {
      return handleResponse(
        res,
        400,
        Object.values(error.errors)
          .map((e) => e.message)
          .join(", "),
      );
    }
    if (error.name === "CastError") {
      return handleResponse(res, 400, `Invalid ${error.path}: ${error.value}`);
    }
    if (error.code === 11000) {
      return handleResponse(res, 400, "Another product already has this SKU or page address. Please change it and try again.");
    }
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   DELETE PRODUCT (Safe Delete)
================================ */
export const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const sellerId = req.user.id;
    const role = req.user.role;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return handleResponse(res, 400, "Valid product ID is required");
    }

    if (role === "admin") {
      return handleResponse(res, 403, ADMIN_NO_EDIT_MESSAGE);
    }
    const query = { _id: id, sellerId };

    const product = await Product.findOne(query);

    if (!product) {
      return handleResponse(res, 404, "Product not found or unauthorized");
    }

    // Safety check: Has this product ever been ordered?
    const hasOrders = await Order.exists({ "items.product": id });

    if (hasOrders) {
      // Case B: Soft-delete / Archive to preserve customer invoices & order history
      await Product.findByIdAndUpdate(id, {
        $set: {
          isDeleted: true,
          status: "inactive",
          stock: 0,
        }
      });
    } else {
      // Case A: Permanently delete from database (no historical dependencies)
      await Product.findByIdAndDelete(id);
    }

    // Enqueue search index removal asynchronously
    await enqueueProductRemoval(id);
    await invalidate(`cache:catalog:product:${id}`);

    try {
      await invalidate(buildKey("catalog", "productList", "*"));
      await invalidate(buildKey("catalog", "categories", "*"));
    } catch (cacheErr) {
      logger.error("Cache invalidation error", {
        scope: "deleteProduct",
        error: cacheErr,
      });
    }

    return handleResponse(
      res, 
      200, 
      hasOrders 
        ? "Product archived and hidden (order history preserved)" 
        : "Product deleted successfully"
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   BULK DELETE PRODUCTS (Safe Bulk Delete)
================================ */
export const bulkDeleteProducts = async (req, res) => {
  try {
    const { productIds } = req.body;
    const sellerId = req.user.id;
    const role = req.user.role;

    if (!Array.isArray(productIds) || productIds.length === 0) {
      return handleResponse(res, 400, "productIds array is required and must not be empty");
    }

    const validIds = productIds
      .filter((id) => id && mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (validIds.length === 0) {
      return handleResponse(res, 400, "No valid product IDs provided");
    }

    if (role === "admin") {
      return handleResponse(res, 403, ADMIN_NO_EDIT_MESSAGE);
    }
    const query = { _id: { $in: validIds }, sellerId };

    const matchingProducts = await Product.find(query).select("_id name").lean();
    if (!matchingProducts.length) {
      return handleResponse(res, 404, "No matching products found to delete or unauthorized");
    }

    const targetIds = matchingProducts.map((p) => p._id);

    // Safety check: Which of these products have past orders?
    const orderedProductIds = await Order.distinct("items.product", {
      "items.product": { $in: targetIds },
    });
    const orderedSet = new Set(orderedProductIds.map(String));

    const toHardDelete = targetIds.filter((id) => !orderedSet.has(String(id)));
    const toSoftDelete = targetIds.filter((id) => orderedSet.has(String(id)));

    // Case A: Hard-delete products without orders
    if (toHardDelete.length > 0) {
      await Product.deleteMany({ _id: { $in: toHardDelete } });
    }

    // Case B: Soft-delete / Archive products with past orders
    if (toSoftDelete.length > 0) {
      await Product.updateMany(
        { _id: { $in: toSoftDelete } },
        {
          $set: {
            isDeleted: true,
            status: "inactive",
            stock: 0,
          },
        }
      );
    }

    // Cleanup search index and catalog caches
    for (const id of targetIds) {
      await enqueueProductRemoval(id);
      await invalidate(`cache:catalog:product:${id}`);
    }

    try {
      await invalidate(buildKey("catalog", "productList", "*"));
      await invalidate(buildKey("catalog", "categories", "*"));
    } catch (cacheErr) {
      logger.error("Cache invalidation error in bulkDeleteProducts", { error: cacheErr });
    }

    const message = toSoftDelete.length > 0
      ? `${targetIds.length} products deleted (${toHardDelete.length} permanently removed, ${toSoftDelete.length} archived to protect order invoices)`
      : `${targetIds.length} products permanently deleted successfully`;

    return handleResponse(res, 200, message, {
      total: targetIds.length,
      hardDeleted: toHardDelete.length,
      softDeleted: toSoftDelete.length,
      message,
    });
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   GET SINGLE PRODUCT
================================ */
export const getProductById = async (req, res) => {
  try {
    const targetId = req.query.id || req.params.id;
    const id = targetId;
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(id);
    const enforceRadius = isCustomerVisibilityRequest(req);

    let nearbySellerSet = null;
    const coords = parseCustomerCoordinates(req.query || {});
    if (enforceRadius && coords.valid) {
      const nearbySellerIds = await getNearbySellerIdsForCustomer(
        coords.lat,
        coords.lng,
      );
      nearbySellerSet = new Set(nearbySellerIds.map(String));
    }

    // One cached copy per product, always under its id: every save drops only the id copy. A copy kept under
    // the name in the link (the apps open a product by it) would go on showing the old price for 5 minutes.
    const cacheId = isObjectId ? id : (await Product.findOne({ slug: id }).select("_id").lean())?._id;
    if (!cacheId) {
      return handleResponse(res, 404, "Product not found");
    }

    const cacheKey = buildKey("catalog", "product", String(cacheId));
    const product = await getOrSet(
      cacheKey,
      async () => {
        return Product.findById(cacheId)
          .select(
            "name slug description sku price salePrice stock lowStockAlert brand brandId weight length breadth height shelfLife countryOfOrigin fssaiLicense mainImage galleryImages headerId categoryId subcategoryId sellerId isMonthlyKit status approvalStatus approvalRequestedAt approvalReviewedAt approvalReviewedBy approvalNote lastSubmittedByRole isFeatured isTopDeal variants variantOptions draftReasons highlights specifications dynamicAttributes trustBadges conditionType refurbishedDetails createdAt deliveryMode isReturnable returnWindowDays returnPolicyNote",
          )
          .populate("brandId", "name slug logo storeName status")
          .populate("headerId", "name slug trustBadges deliveryMode catalogType")
          .populate("categoryId", "name slug trustBadges deliveryMode catalogType")
          .populate("subcategoryId", "name slug trustBadges deliveryMode catalogType")
          .populate("sellerId", "shopName slug pincode address city state")
          .lean();
      },
      getTTL("product"),
    );

    if (!product) {
      return handleResponse(res, 404, "Product not found");
    }

    if (enforceRadius) {
      const approvalState = resolveProductApprovalStatus(product);
      if (product.status !== "active" || approvalState !== PRODUCT_APPROVAL_STATUS.APPROVED) {
        return handleResponse(res, 404, "Product not found");
      }
    }

    if (enforceRadius) {
      let sellerIdForProduct = product?.sellerId?._id
        ? String(product.sellerId._id)
        : product?.sellerId
          ? String(product.sellerId)
          : null;

      if (!sellerIdForProduct || sellerIdForProduct === "null") {
        const rawProduct = await Product.findOne(isObjectId ? { _id: id } : { slug: id })
          .select("sellerId")
          .lean();
        if (rawProduct?.sellerId) sellerIdForProduct = String(rawProduct.sellerId);
      }

      // Hybrid Commerce: Products are available Pan-India via courier or locally via quick commerce pincodes.
      // GPS radius restriction removed so customers never get "Product not available in your area" error.
    }

    const payload = normalizeProductDocumentModeration(product);

    // The "Visit the <Brand> Store" link: only a brand that is switched on. brandId stays a plain id for the forms.
    const brandDoc = product.brandId && typeof product.brandId === "object" && product.brandId.slug ? product.brandId : null;
    payload.brandStore =
      brandDoc && brandDoc.status === "active"
        ? { name: brandDoc.name, slug: brandDoc.slug, logo: brandDoc.logo || "", storeName: brandDoc.storeName || `${brandDoc.name} Store` }
        : null;
    payload.brandId = brandDoc ? String(brandDoc._id) : product.brandId ? String(product.brandId) : null;

    if (req.user) {
      const userId = req.user.id;
      const purchase = await Order.findOne({
        customer: userId,
        "items.product": product._id,
        $or: [
          { orderStatus: { $regex: /^delivered$/i } },
          { status: { $regex: /^delivered$/i } }
        ]
      });
      payload.hasPurchased = !!purchase;

      const existingReview = await Review.findOne({
        userId,
        productId: product._id
      });
      payload.hasReviewed = !!existingReview;
    }

    return handleResponse(
      res,
      200,
      "Product details fetched",
      payload,
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   ADMIN MODERATION LIST
================================ */
export const getModerationProducts = async (req, res) => {
  try {
    const {
      approvalStatus = "all",
      status = "all",
      search = "",
      sellerId,
      category,
      categoryId,
      subcategory,
      subcategoryId,
      header,
      headerId,
      sort = "newest",
    } = req.query;
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 500,
    });

    const andClauses = [{ isDeleted: { $ne: true } }];
    if (status && status !== "all") {
      andClauses.push({ status });
    }
    if (sellerId && sellerId !== "all") {
      andClauses.push({ sellerId });
    }

    const finalHeaderId = header || headerId;
    const finalCategoryId = category || categoryId;
    const finalSubcategoryId = subcategory || subcategoryId;

    if (finalHeaderId && finalHeaderId !== "all") {
      andClauses.push({ headerId: finalHeaderId });
    }

    if (finalCategoryId && finalCategoryId !== "all") {
      if (mongoose.Types.ObjectId.isValid(String(finalCategoryId))) {
        try {
          const catDoc = await Category.findById(finalCategoryId).select("type").lean();
          if (catDoc?.type === "header") {
            andClauses.push({ headerId: finalCategoryId });
          } else {
            andClauses.push({
              $or: [
                { categoryId: finalCategoryId },
                { subcategoryId: finalCategoryId },
                { headerId: finalCategoryId },
              ],
            });
          }
        } catch {
          andClauses.push({ categoryId: finalCategoryId });
        }
      } else {
        andClauses.push({ categoryId: finalCategoryId });
      }
    }

    if (finalSubcategoryId && finalSubcategoryId !== "all") {
      andClauses.push({ subcategoryId: finalSubcategoryId });
    }

    if (search && String(search).trim()) {
      const term = String(search).trim();
      if (isProductTextSearchEnabled() && term.length >= 3) {
        andClauses.push({ $text: { $search: term } });
      } else {
        // P3-5: same substring semantics, now safely escaped.
        const safe = buildSearchRegex(term, { anchored: false });
        andClauses.push({
          $or: [
            { name: safe },
            { slug: safe },
            { sku: safe },
          ],
        });
      }
    }

    const baseQuery = andClauses.length > 0 ? { $and: andClauses } : {};

    let moderatedQuery = { ...baseQuery };
    const approvalFilter = buildApprovalStatusFilter(approvalStatus);
    if (Object.keys(approvalFilter).length > 0) {
      moderatedQuery = { $and: andClauses.length > 0 ? [...andClauses, approvalFilter] : [approvalFilter] };
    }

    const sortMap = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      "name-asc": { name: 1, createdAt: -1 },
      "name-desc": { name: -1, createdAt: -1 },
      "price-asc": { price: 1, createdAt: -1 },
      "price-desc": { price: -1, createdAt: -1 },
      "stock-asc": { stock: 1, createdAt: -1 },
      "stock-desc": { stock: -1, createdAt: -1 },
    };
    const sortQuery = sortMap[String(sort || "newest").toLowerCase()] || sortMap.newest;

    const summaryClauses = andClauses.filter((clause) => !clause.status);
    const summaryBaseQuery = summaryClauses.length > 0 ? { $and: summaryClauses } : { isDeleted: { $ne: true } };

    const lowStockExpr = {
      $expr: {
        $and: [
          {
            $gt: [
              {
                $convert: {
                  input: "$stock",
                  to: "double",
                  onError: 0,
                  onNull: 0,
                },
              },
              0,
            ],
          },
          {
            $lte: [
              {
                $convert: {
                  input: "$stock",
                  to: "double",
                  onError: 0,
                  onNull: 0,
                },
              },
              {
                $let: {
                  vars: {
                    rawThreshold: {
                      $convert: {
                        input: "$lowStockAlert",
                        to: "double",
                        onError: 0,
                        onNull: 0,
                      },
                    },
                  },
                  in: {
                    $cond: [{ $gt: ["$$rawThreshold", 0] }, "$$rawThreshold", 5],
                  },
                },
              },
            ],
          },
        ],
      },
    };

    const [
      items,
      total,
      allCount,
      pendingCount,
      approvedCount,
      rejectedCount,
      summaryTotalCount,
      activeCount,
      lowStockCount,
      outOfStockCount,
    ] = await Promise.all([
      Product.find(moderatedQuery)
        .select(
          "name slug description sku price salePrice stock lowStockAlert brand brandId weight length breadth height shelfLife countryOfOrigin fssaiLicense mainImage galleryImages headerId categoryId subcategoryId sellerId status approvalStatus approvalRequestedAt approvalReviewedAt approvalReviewedBy approvalNote lastSubmittedByRole hiddenByAdmin isFeatured isTopDeal variants variantOptions draftReasons highlights createdAt deliveryMode isReturnable returnWindowDays returnPolicyNote",
        )
        .populate("headerId", "name")
        .populate("categoryId", "name")
        .populate("subcategoryId", "name")
        .populate("sellerId", "shopName name")
        .populate("approvalReviewedBy", "name email")
        .sort(sortQuery)
        .skip(skip)
        .limit(limit)
        .lean(),
      Product.countDocuments(moderatedQuery),
      Product.countDocuments(baseQuery),
      Product.countDocuments(
        andClauses.length > 0
          ? { $and: [...andClauses, { approvalStatus: PRODUCT_APPROVAL_STATUS.PENDING }] }
          : { approvalStatus: PRODUCT_APPROVAL_STATUS.PENDING },
      ),
      Product.countDocuments(
        andClauses.length > 0
          ? { $and: [...andClauses, buildApprovalStatusFilter(PRODUCT_APPROVAL_STATUS.APPROVED)] }
          : buildApprovalStatusFilter(PRODUCT_APPROVAL_STATUS.APPROVED),
      ),
      Product.countDocuments(
        andClauses.length > 0
          ? { $and: [...andClauses, { approvalStatus: PRODUCT_APPROVAL_STATUS.REJECTED }] }
          : { approvalStatus: PRODUCT_APPROVAL_STATUS.REJECTED },
      ),
      Product.countDocuments(summaryBaseQuery),
      Product.countDocuments({ ...summaryBaseQuery, status: "active" }),
      Product.countDocuments({ ...summaryBaseQuery, ...lowStockExpr }),
      Product.countDocuments({ ...summaryBaseQuery, stock: 0 }),
    ]);

    return handleResponse(res, 200, "Moderation products fetched", {
      items: normalizeProductListModeration(items),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      counts: {
        all: allCount,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
      },
      summary: {
        total: summaryTotalCount,
        active: activeCount,
        lowStock: lowStockCount,
        outOfStock: outOfStockCount,
      },
    });
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   ADMIN MODERATION ACTIONS
================================ */
export const approveProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const note = req.body?.approvalNote ?? req.body?.note ?? "";
    const moderationUpdate = buildAdminApprovedModerationUpdate(
      req.user?.id || null,
      note,
    );

    const updated = await Product.findByIdAndUpdate(
      id,
      { $set: moderationUpdate },
      { new: true, runValidators: true },
    )
      .populate("headerId", "name")
      .populate("categoryId", "name")
      .populate("subcategoryId", "name")
      .populate("sellerId", "shopName name")
      .populate("approvalReviewedBy", "name email");

    if (!updated) {
      return handleResponse(res, 404, "Product not found");
    }

    await enqueueProductIndex(id);
    await invalidate(buildKey("catalog", "product", id));
    await invalidate(buildKey("catalog", "productList", "*"));

    return handleResponse(
      res,
      200,
      "Product approved successfully",
      normalizeProductDocumentModeration(updated?.toObject?.() || updated),
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const rejectProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const note = req.body?.approvalNote ?? req.body?.note ?? "";
    const moderationUpdate = buildAdminRejectedModerationUpdate(
      req.user?.id || null,
      note,
    );

    const updated = await Product.findByIdAndUpdate(
      id,
      { $set: moderationUpdate },
      { new: true, runValidators: true },
    )
      .populate("headerId", "name")
      .populate("categoryId", "name")
      .populate("subcategoryId", "name")
      .populate("sellerId", "shopName name")
      .populate("approvalReviewedBy", "name email");

    if (!updated) {
      return handleResponse(res, 404, "Product not found");
    }

    await enqueueProductIndex(id);
    await invalidate(buildKey("catalog", "product", id));
    await invalidate(buildKey("catalog", "productList", "*"));

    return handleResponse(
      res,
      200,
      "Product rejected successfully",
      normalizeProductDocumentModeration(updated?.toObject?.() || updated),
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ================================================================
   GET PRODUCTS BY ALL HEADER CATEGORIES (For Home "All" Tab)
   Returns line-wise header categories with up to max products each
================================================================ */
export const getHeaderProducts = async (req, res) => {
  try {
    const limit = Math.min(Math.max(1, parseInt(req.query.limit || "10", 10)), 20);
    const { lat, lng } = req.query;

    const coords = parseCustomerCoordinates({ lat, lng });
    const effectiveLat = coords.valid ? coords.lat : 22.7196;
    const effectiveLng = coords.valid ? coords.lng : 75.8577;

    const cacheKey = buildKey(
      "catalog",
      "productList",
      `headers:${limit}:${coords.valid ? `${effectiveLat.toFixed(3)}:${effectiveLng.toFixed(3)}` : "all"}`
    );

    const validSections = await getOrSet(
      cacheKey,
      async () => {
        const headers = await Category.find({ type: "header", status: "active" })
          .sort({ sortOrder: 1, name: 1, _id: 1 })
          .lean();

        const filteredHeaders = headers.filter(
          (h) => (h.slug?.toLowerCase() !== "all") && (h.name?.toLowerCase() !== "all")
        );

        if (!filteredHeaders.length) {
          return [];
        }

        const [homeHeroConfig, heroConfigs] = await Promise.all([
          HeroConfig.findOne({ pageType: "home", headerId: null }).lean().catch(() => null),
          HeroConfig.find({
            pageType: "header",
            headerId: { $in: filteredHeaders.map((h) => h._id) },
          }).lean().catch(() => []),
        ]);

        const bannerByHeaderId = new Map();
        const bannersByHeaderId = new Map();

        // 1. First populate from header configs (if any, strictly single banner)
        (heroConfigs || []).forEach((hc) => {
          if (hc.headerId) {
            const activeItems = (hc.banners?.items || []).filter(
              (b) => b.status !== "inactive" && b.imageUrl
            );
            if (activeItems.length > 0) {
              bannerByHeaderId.set(hc.headerId.toString(), activeItems[0].imageUrl);
              bannersByHeaderId.set(hc.headerId.toString(), [activeItems[0]]);
            }
          }
        });

        // 2. Override with homeHeroConfig categorySectionBanners specifically configured for "All" page (single banner)
        (homeHeroConfig?.categorySectionBanners || []).forEach((cs) => {
          if (cs.headerId) {
            const activeItems = (cs.banners || []).filter(
              (b) => b.status !== "inactive" && b.imageUrl && b.imageUrl !== "default"
            );
            if (activeItems.length > 0) {
              bannerByHeaderId.set(cs.headerId.toString(), activeItems[0].imageUrl);
              bannersByHeaderId.set(cs.headerId.toString(), activeItems.slice(0, 6));
            }
          }
        });

        // Products are accessible Pan-India or via local quick delivery; no GPS radius restriction
        const sellerFilter = null;

        // Optimization: Pre-fetch all active descendant categories in one query to prevent N+1 DB round-trips
        const allDescendantCats = await Category.find({
          type: { $in: ["category", "subcategory"] },
          status: "active",
        }).select("_id parentId type").lean();

        const childrenByParent = new Map();
        allDescendantCats.forEach((c) => {
          const pId = c.parentId ? c.parentId.toString() : null;
          if (pId) {
            if (!childrenByParent.has(pId)) childrenByParent.set(pId, []);
            childrenByParent.get(pId).push(c);
          }
        });

        const results = await Promise.all(
          filteredHeaders.map(async (header) => {
            try {
              const childCats = childrenByParent.get(header._id.toString()) || [];
              const childCatIds = childCats.map((c) => c._id);
              const subCats = childCatIds.flatMap((cId) => childrenByParent.get(cId.toString()) || []);
              const subCatIds = subCats.map((s) => s._id);

              const categoryOrClauses = [
                { headerId: header._id },
                ...(childCatIds.length > 0 ? [{ categoryId: { $in: childCatIds } }] : []),
                ...(subCatIds.length > 0 ? [{ subcategoryId: { $in: subCatIds } }] : []),
              ];

              const prodQuery = {
                status: "active",
                approvalStatus: { $ne: "rejected" },
                $or: categoryOrClauses,
              };

              if (sellerFilter) {
                prodQuery.$and = [sellerFilter];
              }

              let items = await Product.find(prodQuery)
                .select("_id name slug price salePrice stock mainImage variants variantOptions rating ratingsCount weight unit brand brandId isFeatured isTopDeal deliveryMode headerId categoryId subcategoryId sellerId")
                .sort({ isFeatured: -1, createdAt: -1 })
                .limit(limit)
                .lean();

              if ((!items || items.length === 0) && sellerFilter) {
                delete prodQuery.$and;
                items = await Product.find(prodQuery)
                  .select("_id name slug price salePrice stock mainImage variants variantOptions rating ratingsCount weight unit brand brandId isFeatured isTopDeal deliveryMode headerId categoryId subcategoryId sellerId")
                  .sort({ isFeatured: -1, createdAt: -1 })
                  .limit(limit)
                  .lean();
              }

              const cmsBanners = bannersByHeaderId.get(header._id.toString()) || [];
              const cmsBanner = bannerByHeaderId.get(header._id.toString()) || header.banner || null;

              return {
                header: {
                  _id: header._id,
                  name: header.name,
                  slug: header.slug,
                  image: header.image || null,
                  banner: cmsBanner,
                  banners: cmsBanners,
                  iconId: header.iconId || null,
                  headerColor: header.headerColor || null,
                  headerFontColor: header.headerFontColor || null,
                  sortOrder: header.sortOrder ?? 0,
                  deliveryMode: header.deliveryMode || "both",
                },
                products: (items || []).map((p) => {
                  const firstVar = p.variants?.[0];
                  const vSalePrice = Number(firstVar?.salePrice || 0);
                  const vPrice = Number(firstVar?.price || 0);
                  const hasVarDiscount = vSalePrice > 0 && vPrice > vSalePrice;

                  return {
                    ...p,
                    id: p._id,
                    deliveryMode: p.deliveryMode || header.deliveryMode || "inherit",
                    headerId: p.headerId || header._id,
                    headerCategory: {
                      _id: header._id,
                      name: header.name,
                      slug: header.slug,
                      deliveryMode: header.deliveryMode || "both",
                    },
                    image: p.mainImage || (p.variants?.[0]?.images?.[0]) || "",
                    price: hasVarDiscount ? vSalePrice : (p.salePrice || p.price),
                    originalPrice: hasVarDiscount ? vPrice : (p.price || p.salePrice),
                    weight: p.weight || "1 unit",
                    rating: p.rating || 5.0,
                  };
                }),
              };
            } catch (catErr) {
              return null;
            }
          })
        );

        return results.filter(Boolean);
      },
      60
    );

    return handleResponse(res, 200, "Header products fetched successfully", validSections || []);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};


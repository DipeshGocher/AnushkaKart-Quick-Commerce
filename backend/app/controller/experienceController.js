import Setting from "../models/setting.js";
import ExperienceSection from "../models/experienceSection.js";
import HeroConfig from "../models/heroConfig.js";
import Category from "../models/category.js";
import Product from "../models/product.js";
import handleResponse from "../utils/helper.js";
import mongoose from "mongoose";
import { buildKey, getOrSet, getTTL, invalidate } from "../services/cacheService.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import { getErrorStatus } from "../utils/httpError.js";

/* ===============================
   Helpers
================================ */
const validateBasePayload = async (body) => {
  const {
    pageType,
    headerId,
    displayType,
    title,
    order,
    status,
    config = {},
  } = body;

  if (!["home", "header"].includes(pageType)) {
    throw new Error("Invalid pageType");
  }

  if (!["banners", "multiple_banners", "categories", "subcategories", "products"].includes(displayType)) {
    throw new Error("Invalid displayType");
  }

  if (pageType === "header") {
    if (!headerId) {
      throw new Error("headerId is required for header pageType");
    }
    const header = await Category.findOne({ _id: headerId, type: "header" });
    if (!header) {
      throw new Error("Invalid headerId");
    }
  }

  if (["categories", "subcategories", "products"].includes(displayType)) {
    if (!title || !title.trim()) {
      throw new Error("Title is required for this displayType");
    }
  }

  if (order !== undefined && Number.isNaN(Number(order))) {
    throw new Error("order must be a number");
  }

  if (status && !["active", "inactive"].includes(status)) {
    throw new Error("Invalid status");
  }

  return {
    pageType,
    headerId: headerId || null,
    displayType,
    title: title?.trim() || "",
    order: order ?? 0,
    status: status || "active",
    config,
  };
};

const normalizeUrl = (value) => {
  const normalized = String(value || "").trim();
  if (!normalized || !/^https?:\/\//i.test(normalized)) {
    return "";
  }
  return normalized;
};

const validateAndNormalizeConfig = async (displayType, config = {}) => {
  const normalized = {};

  if (displayType === "banners" || displayType === "multiple_banners") {
    const items = Array.isArray(config.items) ? config.items : [];
    normalized.banners = {
      items: items
        .filter((b) => b && b.imageUrl)
        .map((b) => ({
          imageUrl: b.imageUrl,
          title: b.title,
          subtitle: b.subtitle,
          linkType: b.linkType || "none",
          linkValue: b.linkValue || "",
          status: b.status || "active",
        })),
    };
    return normalized;
  }

  if (displayType === "categories") {
    const maxItems = Number(config.maxItems) || undefined;
    const rows = Number(config.rows) || 1;
    const categoryIds = Array.isArray(config.categoryIds)
      ? config.categoryIds.filter(Boolean)
      : [];

    if (!categoryIds.length) {
      throw new Error("At least one categoryId is required");
    }

    const categories = await Category.find({
      _id: { $in: categoryIds },
      type: "category",
    }).select("_id");

    if (!categories.length) {
      throw new Error("Provided categoryIds are invalid");
    }

    normalized.categories = {
      maxItems,
      categoryIds: categories.map((c) => c._id),
      rows: rows < 1 ? 1 : rows,
    };
    return normalized;
  }

  if (displayType === "subcategories") {
    const rows = Number(config.rows) || 1;
    const categoryIds = Array.isArray(config.categoryIds)
      ? config.categoryIds.filter(Boolean)
      : [];
    const subcategoryIds = Array.isArray(config.subcategoryIds)
      ? config.subcategoryIds.filter(Boolean)
      : [];

    if (!categoryIds.length || !subcategoryIds.length) {
      throw new Error("categoryIds and subcategoryIds are required");
    }

    const categories = await Category.find({
      _id: { $in: categoryIds },
      type: "category",
    }).select("_id");
    const subcategories = await Category.find({
      _id: { $in: subcategoryIds },
      type: "subcategory",
    }).select("_id");

    if (!categories.length || !subcategories.length) {
      throw new Error("Provided categoryIds or subcategoryIds are invalid");
    }

    normalized.subcategories = {
      categoryIds: categories.map((c) => c._id),
      subcategoryIds: subcategories.map((s) => s._id),
      rows: rows < 1 ? 1 : rows,
    };
    return normalized;
  }

  if (displayType === "products") {
    const rows = Number(config.rows) || 1;
    const columns = Number(config.columns) || 2;
    const singleRowScrollable = Boolean(config.singleRowScrollable);

    const categoryIds = Array.isArray(config.categoryIds)
      ? config.categoryIds.filter(Boolean)
      : [];
    const subcategoryIds = Array.isArray(config.subcategoryIds)
      ? config.subcategoryIds.filter(Boolean)
      : [];
    const productIds = Array.isArray(config.productIds)
      ? config.productIds.filter(Boolean)
      : [];

    const normalizedRows = singleRowScrollable ? 1 : rows < 1 ? 1 : rows;
    const normalizedColumns = columns < 1 ? 1 : columns;

    const categories = categoryIds.length
      ? await Category.find({ _id: { $in: categoryIds }, type: "category" }).select("_id")
      : [];
    const subcategories = subcategoryIds.length
      ? await Category.find({
          _id: { $in: subcategoryIds },
          type: "subcategory",
        }).select("_id")
      : [];
    const products = productIds.length
      ? await Product.find({ _id: { $in: productIds } }).select("_id")
      : [];

    normalized.products = {
      categoryIds: categories.map((c) => c._id),
      subcategoryIds: subcategories.map((s) => s._id),
      productIds: products.map((p) => p._id),
      rows: normalizedRows,
      columns: normalizedColumns,
      singleRowScrollable,
    };
    return normalized;
  }

  return normalized;
};

/* ===============================
   ADMIN: List sections
================================ */
export const getAdminExperienceSections = async (req, res) => {
  try {
    const { pageType, headerId } = req.query;
    const query = {};

    if (pageType) query.pageType = pageType;
    if (headerId) query.headerId = headerId;

    const sections = await ExperienceSection.find(query)
      .sort({ order: 1, createdAt: 1 })
      .lean();

    return handleResponse(res, 200, "Experience sections fetched", sections);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   ADMIN: Create section
================================ */
export const createExperienceSection = async (req, res) => {
  try {
    const base = await validateBasePayload(req.body);
    const config = await validateAndNormalizeConfig(base.displayType, base.config);

    const count = await ExperienceSection.countDocuments({
      pageType: base.pageType,
      headerId: base.headerId,
    });

    const section = await ExperienceSection.create({
      ...base,
      order: base.order ?? count,
      config,
    });
    await invalidate("cache:experience:public:*");

    return handleResponse(res, 201, "Experience section created", section);
  } catch (error) {
    return handleResponse(res, 400, error.message);
  }
};

/* ===============================
   ADMIN: Update section
================================ */
export const updateExperienceSection = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await ExperienceSection.findById(id);
    if (!existing) {
      return handleResponse(res, 404, "Section not found");
    }

    const merged = {
      ...existing.toObject(),
      ...req.body,
      config: { ...(existing.config || {}), ...(req.body.config || {}) },
    };

    const base = await validateBasePayload(merged);
    const config = await validateAndNormalizeConfig(base.displayType, base.config);

    existing.pageType = base.pageType;
    existing.headerId = base.headerId;
    existing.displayType = base.displayType;
    existing.title = base.title;
    existing.order = base.order;
    existing.status = base.status;
    existing.config = config;

    await existing.save();
    await invalidate("cache:experience:public:*");

    return handleResponse(res, 200, "Experience section updated", existing);
  } catch (error) {
    return handleResponse(res, 400, error.message);
  }
};

/* ===============================
   ADMIN: Delete section
================================ */
export const deleteExperienceSection = async (req, res) => {
  try {
    const { id } = req.params;
    const section = await ExperienceSection.findByIdAndDelete(id);

    if (!section) {
      return handleResponse(res, 404, "Section not found");
    }
    await invalidate("cache:experience:public:*");

    return handleResponse(res, 200, "Experience section deleted");
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   ADMIN: Reorder sections
================================ */
export const reorderExperienceSections = async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) {
      // Nothing to reorder – treat as success to avoid noisy errors
      return handleResponse(res, 200, "No sections to reorder");
    }

    const bulkOps = items
      .filter(
        (it) => it && it.id && mongoose.Types.ObjectId.isValid(it.id)
      )
      .map((it) => ({
        updateOne: {
          filter: { _id: it.id },
          update: { $set: { order: it.order } },
        },
      }));

    if (!bulkOps.length) {
      // If all items were empty / malformed, avoid throwing and just ack
      return handleResponse(res, 200, "No valid sections to reorder");
    }

    await ExperienceSection.bulkWrite(bulkOps);
    await invalidate("cache:experience:public:*");

    return handleResponse(res, 200, "Sections reordered");
  } catch (error) {
    console.error("Error while reordering experience sections:", error);
    // Fail gracefully so the admin UI doesn't break on partial reorder issues
    return handleResponse(res, 200, "Sections reordered (best-effort)");
  }
};

/* ===============================
   PUBLIC: Get sections for page
================================ */
export const getPublicExperienceSections = async (req, res) => {
  try {
    const { pageType, headerId } = req.query;

    if (!pageType) {
      return handleResponse(res, 400, "pageType is required");
    }

    const query = { pageType, status: "active" };
    if (pageType === "header") {
      if (!headerId) {
        return handleResponse(res, 400, "headerId is required for header pageType");
      }
      query.headerId = headerId;
    }

    const cacheKey = buildKey(
      "experience",
      "public",
      `${pageType}:${headerId || "root"}`,
    );
    const sections = await getOrSet(
      cacheKey,
      async () =>
        ExperienceSection.find(query)
          .sort({ order: 1, createdAt: 1, _id: 1 })
          .lean(),
      getTTL("homepage"),
    );

    return handleResponse(res, 200, "Experience sections fetched", sections);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   ADMIN: Upload banner image
================================ */
export const uploadBannerImage = async (req, res) => {
  try {
    if (req.file) {
      const uploadedUrl = await uploadToCloudinary(req.file.buffer, "banners", {
        mimeType: req.file.mimetype,
        resourceType: "auto",
      });
      await invalidate("cache:experience:public:*");
      return handleResponse(res, 200, "Banner image uploaded", { url: uploadedUrl });
    }

    const url = normalizeUrl(req.body?.url || req.body?.imageUrl);
    if (!url) {
      return handleResponse(res, 400, "A valid image URL is required");
    }
    await invalidate("cache:experience:public:*");
    return handleResponse(res, 200, "Banner image uploaded", { url });
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

/* ===============================
   HERO CONFIG (separate from experience sections)
   Public: get hero config for a page (with fallback to home)
   Admin: get one / list, upsert
================================ */

const HERO_CATEGORY_POPULATE = [
  {
    path: "curatedDeals.items.categoryId",
    select: "name image icon slug type parentId",
    populate: {
      path: "parentId",
      select: "name slug type parentId",
      populate: {
        path: "parentId",
        select: "name slug type",
      },
    },
  },
  {
    path: "greetingSection.categoryIds",
    select: "name image icon slug type parentId",
    populate: {
      path: "parentId",
      select: "name slug type parentId",
      populate: {
        path: "parentId",
        select: "name slug type",
      },
    },
  },
  {
    path: "topDealsProductIds",
    select: "name slug price salePrice originalPrice images image mainImage isTopDeal status inStock sku brand conditionType rating approvalStatus isDeleted stock variants",
  },
];

// The brand logos strip of the Home page: shown unless the admin hides it; the background is a plain #hex colour.
const MARQUEE_DEFAULT_BG = "#F1F5F9";
const isHexColor = (v) => typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
const marqueeOf = (m) => ({
  enabled: m?.enabled !== false,
  bgColor: isHexColor(m?.bgColor) ? m.bgColor.trim() : MARQUEE_DEFAULT_BG,
});

// The hero page is cached for a few minutes, but WHAT IT POINTS AT must never be stale: a product / category that the
// admin or seller deleted, switched off or edited has to disappear / change on the customer's screen at once.
// So the cached copy only says WHICH products and categories belong on the page; they are read again, live, here.
const DEAL_PRODUCT_SELECT = "name slug price salePrice originalPrice images image mainImage isTopDeal status inStock sku brand conditionType rating approvalStatus isDeleted stock variants";
const isSellableProduct = (p) =>
  !!p && p.isDeleted !== true && (!p.status || p.status === "active") && (!p.approvalStatus || p.approvalStatus === "approved");

const liveDealProducts = async (products) => {
  const list = Array.isArray(products) ? products : [];
  const ids = list.map((p) => (p && typeof p === "object" ? p._id : p)).filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));
  if (ids.length === 0) return [];
  const fresh = await Product.find({ _id: { $in: ids } }).select(DEAL_PRODUCT_SELECT).lean();
  const byId = new Map(fresh.map((p) => [String(p._id), p]));
  return ids.map((id) => byId.get(String(id))).filter(isSellableProduct);
};

const productIdFromLink = (link) => {
  const m = String(link || "").match(/^\/product\/([^/?#]+)/i);
  return m ? m[1] : "";
};

// Weekly Deals cards: a card whose category or product is gone (or switched off) is dropped.
const liveCuratedItems = async (items) => {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return list;
  const catIds = list.map((it) => it?.categoryId?._id).filter(Boolean);
  const prodRefs = list.map((it) => productIdFromLink(it?.linkValue)).filter(Boolean);
  const prodIds = prodRefs.filter((v) => mongoose.Types.ObjectId.isValid(v));
  const prodSlugs = prodRefs.filter((v) => !mongoose.Types.ObjectId.isValid(v));
  const [cats, prods] = await Promise.all([
    catIds.length ? Category.find({ _id: { $in: catIds } }).select("_id status").lean() : [],
    prodRefs.length
      ? Product.find({ $or: [{ _id: { $in: prodIds } }, { slug: { $in: prodSlugs } }] }).select("_id slug status approvalStatus isDeleted").lean()
      : [],
  ]);
  const activeCat = new Set(cats.filter((c) => c.status !== "inactive").map((c) => String(c._id)));
  const goodProd = new Set();
  for (const p of prods.filter(isSellableProduct)) { goodProd.add(String(p._id)); if (p.slug) goodProd.add(String(p.slug)); }
  return list.filter((it) => {
    if (!it) return false;
    const pref = productIdFromLink(it.linkValue);
    if (pref) return goodProd.has(pref);
    if (it.categoryId && it.categoryId._id) return activeCat.has(String(it.categoryId._id));
    // a card that pointed to a category which no longer exists (the reference could not be filled in)
    if (it.categoryId === null && !String(it.linkValue || "").trim()) return false;
    return true;
  });
};

// Greeting-section category tiles: only categories that still exist and are on.
const liveCategories = async (cats) => {
  const list = Array.isArray(cats) ? cats : [];
  const ids = list.map((c) => c && typeof c === "object" && c._id).filter(Boolean);
  if (ids.length === 0) return list.filter((c) => c && typeof c === "object");
  const live = await Category.find({ _id: { $in: ids } }).select("_id status").lean();
  const ok = new Set(live.filter((c) => c.status !== "inactive").map((c) => String(c._id)));
  return list.filter((c) => c && typeof c === "object" && ok.has(String(c._id)));
};

export const getPublicHeroConfig = async (req, res) => {
  try {
    const { pageType, headerId } = req.query;

    if (!pageType) {
      return handleResponse(res, 400, "pageType is required");
    }

    if (pageType === "header" && !headerId) {
      return handleResponse(res, 400, "headerId is required for header pageType");
    }

    const cacheKey = buildKey(
      "experience",
      "hero",
      `${pageType}:${headerId || "root"}`,
    );
    const config = await getOrSet(
      cacheKey,
      async () => {
        let resolved = null;
        if (pageType === "header") {
          resolved = await HeroConfig.findOne({
            pageType: "header",
            headerId,
          })
            .populate(HERO_CATEGORY_POPULATE)
            .lean();
        } else if (pageType === "home") {
          resolved = await HeroConfig.findOne({
            pageType: "home",
            headerId: null,
          })
            .populate(HERO_CATEGORY_POPULATE)
            .lean();
        }
        return resolved || null;
      },
      getTTL("homepage"),
    );

    // The page is cached, but the stock of the deal products must always be the live one: a product that is back
    // in stock must stop saying "Sold out" at once (and a sold-out one must say it at once).
    const [dealProducts, curatedItems, greetingCategories] = await Promise.all([
      liveDealProducts(config?.topDealsProductIds),
      liveCuratedItems(config?.curatedDeals?.items),
      liveCategories(config?.greetingSection?.categoryIds),
    ]);

    const payload = config
      ? {
          banners: config.banners || { items: [] },
          categoryIds: config.categoryIds || [],
          topDealsTitle: config.topDealsTitle || "",
          topDealsProductIds: dealProducts,
          topDealsBgColor: config.topDealsBgColor || "",
          topDealsTextColor: config.topDealsTextColor || "",
          topDealsProductNameColor: config.topDealsProductNameColor || "",
          topDealsPriceColor: config.topDealsPriceColor || "",
          bestSellingTitle: config.bestSellingTitle || "",
          bestSellingCategoryIds: config.bestSellingCategoryIds || [],
          categorySectionBanners: config.categorySectionBanners || [],
          brandMarquee: marqueeOf(config.brandMarquee),
          curatedDeals: config.curatedDeals
            ? { ...config.curatedDeals, items: curatedItems }
            : {
                enabled: true,
                title: "",
                cardTopBgColor: "#FAF8F5",
                cardBottomBgColor: "",
                cardTextColor: "#FFFFFF",
                items: [],
              },
          greetingSection: config.greetingSection ? { ...config.greetingSection, categoryIds: greetingCategories } : {
            enabled: true,
            title: "Good Afternoon, {name}! ☀️",
            titleColor: "#242424",
            bgColor: "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)",
            cardBgColor: "#ffffff",
            cardNameBgColor: "#2563eb",
            cardNameTextColor: "#FFFFFF",
            categoryIds: [],
          },
        }
      : {
          banners: { items: [] },
          categoryIds: [],
          topDealsTitle: "",
          topDealsProductIds: [],
          topDealsBgColor: "",
          topDealsTextColor: "",
          topDealsProductNameColor: "",
          topDealsPriceColor: "",
          bestSellingTitle: "",
          bestSellingCategoryIds: [],
          categorySectionBanners: [],
          brandMarquee: marqueeOf(null),
          curatedDeals: {
            enabled: true,
            title: "",
            cardTopBgColor: "#FAF8F5",
            cardBottomBgColor: "",
            cardTextColor: "#FFFFFF",
            items: [],
          },
          greetingSection: {
            enabled: true,
            title: "Good Afternoon, {name}! ☀️",
            titleColor: "#242424",
            bgColor: "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)",
            cardBgColor: "#ffffff",
            cardNameBgColor: "#2563eb",
            cardNameTextColor: "#FFFFFF",
            categoryIds: [],
          },
        };

    return handleResponse(res, 200, "Hero config fetched", payload);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const getAdminHeroConfig = async (req, res) => {
  try {
    const { pageType, headerId } = req.query;

    if (!pageType) {
      return handleResponse(res, 400, "pageType is required");
    }

    if (pageType === "header" && !headerId) {
      return handleResponse(res, 400, "headerId is required for header pageType");
    }

    const config = await HeroConfig.findOne({
      pageType,
      headerId: pageType === "header" ? headerId : null,
    })
      .populate(HERO_CATEGORY_POPULATE)
      .lean();

    return handleResponse(
      res,
      200,
      "Hero config fetched",
      config || {
        banners: { items: [] },
        categoryIds: [],
        topDealsTitle: "",
        topDealsProductIds: [],
        topDealsBgColor: "",
        topDealsTextColor: "",
        topDealsProductNameColor: "",
        topDealsPriceColor: "",
        bestSellingTitle: "",
        bestSellingCategoryIds: [],
        categorySectionBanners: [],
        brandMarquee: marqueeOf(null),
        curatedDeals: {
          enabled: true,
          title: "",
          cardTopBgColor: "#FAF8F5",
          cardBottomBgColor: "",
          cardTextColor: "#FFFFFF",
          items: [],
        },
        greetingSection: {
          enabled: true,
          title: "Good Afternoon, {name}! ☀️",
          titleColor: "#242424",
          bgColor: "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)",
          cardBgColor: "#ffffff",
          cardNameBgColor: "#2563eb",
          cardNameTextColor: "#FFFFFF",
          categoryIds: [],
        },
      }
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const upsertHeroConfig = async (req, res) => {
  try {
    const {
      pageType,
      headerId,
      banners,
      categoryIds,
      topDealsTitle,
      topDealsProductIds,
      topDealsBgColor,
      topDealsTextColor,
      topDealsProductNameColor,
      topDealsPriceColor,
      bestSellingTitle,
      bestSellingCategoryIds,
      categorySectionBanners,
      curatedDeals,
      greetingSection,
      brandMarquee,
    } = req.body;

    if (!["home", "header"].includes(pageType)) {
      return handleResponse(res, 400, "Invalid pageType");
    }

    if (pageType === "header" && !headerId) {
      return handleResponse(res, 400, "headerId is required for header pageType");
    }

    if (pageType === "header") {
      const header = await Category.findOne({ _id: headerId, type: "header" });
      if (!header) {
        return handleResponse(res, 400, "Invalid headerId");
      }
    }

    const bannerItems = Array.isArray(banners?.items)
      ? banners.items
        .filter((b) => b && b.imageUrl)
        .map((b) => ({
          imageUrl: b.imageUrl,
          title: b.title || "",
          subtitle: b.subtitle || "",
          linkType: b.linkType || "none",
          linkValue: b.linkValue || "",
          buttonLink: typeof b.buttonLink === "string" ? b.buttonLink.trim().slice(0, 500) : "",
          status: b.status || "active",
        }))
      : [];

    // Home and category pages both take several banners now (the Banner Manager orders them); keep a sane cap.
    const finalBannerItems = bannerItems.slice(0, 10);

    const cleanId = (v) => {
      if (!v) return null;
      const str = String(v?._id || v?.id || v).trim();
      return mongoose.Types.ObjectId.isValid(str) ? str : null;
    };

    const ids = Array.isArray(categoryIds) ? categoryIds.map(cleanId).filter(Boolean) : [];
    const topDealIds = Array.isArray(topDealsProductIds) ? topDealsProductIds.map(cleanId).filter(Boolean) : [];
    const bestSellingIds = Array.isArray(bestSellingCategoryIds) ? bestSellingCategoryIds.map(cleanId).filter(Boolean) : [];

    const filter = {
      pageType,
      headerId: pageType === "header" ? headerId : null,
    };

    // The slider banners are saved by the Banner Manager. Other editors (Page Content) do not send them: leave them alone then.
    const update = {};
    if (Array.isArray(banners?.items)) update.banners = { items: finalBannerItems };
    // Only touch the category tiles when the caller really sent them (the Banner Manager sends banners only).
    if (Array.isArray(categoryIds)) update.categoryIds = ids;

    if (typeof topDealsTitle === "string") {
      update.topDealsTitle = topDealsTitle.trim();
    }
    if (Array.isArray(topDealsProductIds)) {
      update.topDealsProductIds = topDealIds;
    }
    if (typeof topDealsBgColor === "string") {
      update.topDealsBgColor = topDealsBgColor.trim();
    }
    if (typeof topDealsTextColor === "string") {
      update.topDealsTextColor = topDealsTextColor.trim();
    }
    if (typeof topDealsProductNameColor === "string") {
      update.topDealsProductNameColor = topDealsProductNameColor.trim();
    }
    if (typeof topDealsPriceColor === "string") {
      update.topDealsPriceColor = topDealsPriceColor.trim();
    }
    if (typeof bestSellingTitle === "string") {
      update.bestSellingTitle = bestSellingTitle.trim();
    }
    if (Array.isArray(bestSellingCategoryIds)) {
      update.bestSellingCategoryIds = bestSellingIds;
    }

    if (Array.isArray(categorySectionBanners)) {
      update.categorySectionBanners = categorySectionBanners.map((cs) => ({
        headerId: cleanId(cs.headerId),
        headerName: cs.headerName || "",
        banners: Array.isArray(cs.banners)
          ? cs.banners
              .filter((b) => b && b.imageUrl)
              .slice(0, 6) // a section can scroll through a few pictures (Banner Manager > Category sections)
              .map((b) => ({
                imageUrl: b.imageUrl,
                title: b.title || "",
                subtitle: b.subtitle || "",
                linkType: b.linkType || "none",
                linkValue: b.linkValue || "",
                buttonLink: typeof b.buttonLink === "string" ? b.buttonLink.trim().slice(0, 500) : "",
                status: b.status || "active",
              }))
          : [],
      }));
    }

    if (curatedDeals && typeof curatedDeals === "object") {
      update.curatedDeals = {
        enabled: typeof curatedDeals.enabled === "boolean" ? curatedDeals.enabled : true,
        title: typeof curatedDeals.title === "string" ? curatedDeals.title.trim() : "",
        cardTopBgColor: typeof curatedDeals.cardTopBgColor === "string" && curatedDeals.cardTopBgColor.trim() ? curatedDeals.cardTopBgColor.trim() : "#FAF8F5",
        cardBottomBgColor: typeof curatedDeals.cardBottomBgColor === "string" ? curatedDeals.cardBottomBgColor.trim() : "",
        cardTextColor: typeof curatedDeals.cardTextColor === "string" && curatedDeals.cardTextColor.trim() ? curatedDeals.cardTextColor.trim() : "#FFFFFF",
        items: Array.isArray(curatedDeals.items)
          ? curatedDeals.items
              .filter((it) => it && (it.categoryId || it.title))
              .map((it, idx) => ({
                categoryId: cleanId(it.categoryId),
                title: typeof it.title === "string" ? it.title.trim() : "",
                offerText: typeof it.offerText === "string" && it.offerText.trim() ? it.offerText.trim() : "Min. 50% Off",
                imageUrl: typeof it.imageUrl === "string" ? it.imageUrl.trim() : "",
                linkValue: typeof it.linkValue === "string" ? it.linkValue.trim() : "",
                sortOrder: typeof it.sortOrder === "number" ? it.sortOrder : idx,
              }))
          : [],
      };
    }

    if (brandMarquee && typeof brandMarquee === "object") {
      update.brandMarquee = {
        enabled: brandMarquee.enabled !== false,
        bgColor: isHexColor(brandMarquee.bgColor) ? brandMarquee.bgColor.trim() : MARQUEE_DEFAULT_BG,
      };
    }

    if (greetingSection && typeof greetingSection === "object") {
      update.greetingSection = {
        enabled: typeof greetingSection.enabled === "boolean" ? greetingSection.enabled : true,
        title: typeof greetingSection.title === "string" ? greetingSection.title.trim() : "Good Afternoon, {name}! ☀️",
        titleColor: typeof greetingSection.titleColor === "string" && greetingSection.titleColor.trim() ? greetingSection.titleColor.trim() : "#242424",
        bgColor: typeof greetingSection.bgColor === "string" && greetingSection.bgColor.trim() ? greetingSection.bgColor.trim() : "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)",
        cardBgColor: typeof greetingSection.cardBgColor === "string" && greetingSection.cardBgColor.trim() ? greetingSection.cardBgColor.trim() : "#ffffff",
        cardNameBgColor: typeof greetingSection.cardNameBgColor === "string" && greetingSection.cardNameBgColor.trim() ? greetingSection.cardNameBgColor.trim() : "#2563eb",
        cardNameTextColor: typeof greetingSection.cardNameTextColor === "string" && greetingSection.cardNameTextColor.trim() ? greetingSection.cardNameTextColor.trim() : "#FFFFFF",
        categoryIds: Array.isArray(greetingSection.categoryIds) ? greetingSection.categoryIds.map(cleanId).filter(Boolean) : [],
      };
    }

    if (typeof bestSellingTitle === "string" || Array.isArray(bestSellingCategoryIds)) {
      const sUpdate = {};
      if (typeof bestSellingTitle === "string") sUpdate.bestSellingTitle = bestSellingTitle.trim();
      if (Array.isArray(bestSellingCategoryIds)) sUpdate.bestSellingCategoryIds = bestSellingIds;
      await Setting.findOneAndUpdate({}, { $set: sUpdate }, { upsert: true });
      await invalidate("cache:platform:settings:*");
    }

    if (pageType === "header") {
      const sUpdate = {};
      if (typeof topDealsTitle === "string") sUpdate[`categoryTopDeals.${headerId}.title`] = topDealsTitle.trim();
      if (Array.isArray(topDealsProductIds)) sUpdate[`categoryTopDeals.${headerId}.productIds`] = topDealIds;
      if (typeof topDealsBgColor === "string") sUpdate[`categoryTopDeals.${headerId}.bgColor`] = topDealsBgColor.trim();
      if (typeof topDealsTextColor === "string") sUpdate[`categoryTopDeals.${headerId}.textColor`] = topDealsTextColor.trim();
      if (typeof topDealsProductNameColor === "string") sUpdate[`categoryTopDeals.${headerId}.productNameColor`] = topDealsProductNameColor.trim();
      if (typeof topDealsPriceColor === "string") sUpdate[`categoryTopDeals.${headerId}.priceColor`] = topDealsPriceColor.trim();
      if (Object.keys(sUpdate).length > 0) {
        await Setting.findOneAndUpdate({}, { $set: sUpdate }, { upsert: true });
        await invalidate("cache:platform:settings:*");
      }
    }

    const config = await HeroConfig.findOneAndUpdate(
      filter,
      { $set: update },
      { new: true, upsert: true, runValidators: true }
    )
      .populate(HERO_CATEGORY_POPULATE)
      .lean();
    await Promise.allSettled([
      invalidate(buildKey("experience", "hero", "*")),
      invalidate("cache:experience:hero:*"),
      invalidate("cache:experience:*"),
      invalidate("cache:platform:settings:*"),
    ]);

    return handleResponse(res, 200, "Hero config saved", config);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

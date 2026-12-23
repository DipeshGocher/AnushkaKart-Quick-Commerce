/**
 * Bulk category upload (admin only): download the Excel template, check a filled file (preview) and
 * save it. Preview and save run the same checks on the same file. Rows with a mistake are skipped
 * and explained; every other row is saved.
 */
import Category from "../models/category.js";
import { handleResponse } from "../utils/helper.js";
import logger from "../services/logger.js";
import { buildKey, invalidate } from "../services/cacheService.js";
import { MAX_FILE_BYTES } from "../services/bulkProduct/columns.js";
import { planCategories, publicPlan, rowsFromMatrix } from "../services/bulkCategory/plan.js";
import { commitPlan } from "../services/bulkCategory/commit.js";
import { buildTemplateBuffer, readCategoriesMatrix } from "../services/bulkCategory/workbook.js";

const XLSX_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
  "application/zip",
]);

let committing = false; // a save is running (blocks a double click / a second admin)

async function planFromRequest(req, res) {
  const file = req.file;
  if (!file || !file.buffer) {
    handleResponse(res, 400, "Please choose the Excel file to upload.");
    return null;
  }
  if (file.size > MAX_FILE_BYTES || file.buffer.length > MAX_FILE_BYTES) {
    handleResponse(res, 400, "The file is larger than 5 MB.");
    return null;
  }
  const name = String(file.originalname || "").toLowerCase();
  if (!name.endsWith(".xlsx") || (file.mimetype && !XLSX_TYPES.has(file.mimetype))) {
    handleResponse(res, 400, "Please upload the .xlsx template file.");
    return null;
  }
  // .xlsx is a zip file: it must start with "PK"
  if (file.buffer[0] !== 0x50 || file.buffer[1] !== 0x4b) {
    handleResponse(res, 400, "This is not a valid .xlsx file.");
    return null;
  }

  const matrix = await readCategoriesMatrix(file.buffer);
  const { rows, fileErrors } = rowsFromMatrix(matrix);
  if (fileErrors.length) {
    handleResponse(res, 400, fileErrors[0], { fileErrors });
    return null;
  }
  const existing = await Category.find({}).select("_id name slug type parentId sortOrder catalogType").lean();
  return { plan: planCategories(rows, existing) };
}

/** GET /admin/categories/bulk/template */
export const downloadTemplate = async (req, res) => {
  try {
    const buffer = await buildTemplateBuffer();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="category-upload-template.xlsx"');
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(buffer);
  } catch (error) {
    logger.error("Bulk category template error", { scope: "bulkCategory", error });
    return handleResponse(res, error.statusCode || 500, error.message || "Could not create the template.");
  }
};

/** POST /admin/categories/bulk/preview  (multipart, field "file") */
export const previewBulk = async (req, res) => {
  try {
    const out = await planFromRequest(req, res);
    if (!out) return undefined;
    return handleResponse(res, 200, "File checked", publicPlan(out.plan));
  } catch (error) {
    logger.error("Bulk category preview error", { scope: "bulkCategory", error });
    return handleResponse(res, error.statusCode || 500, error.message || "Could not check the file.");
  }
};

/** POST /admin/categories/bulk/commit  (multipart, field "file") */
export const commitBulk = async (req, res) => {
  if (committing) {
    return handleResponse(res, 409, "A category upload is already running. Please wait for it to finish.");
  }
  committing = true;
  try {
    const out = await planFromRequest(req, res);
    if (!out) return undefined;
    const { plan } = out;

    const outcome = await commitPlan(plan, { createCategory: (data) => Category.create(data) });

    try {
      await Promise.allSettled([
        invalidate(buildKey("catalog", "categories", "*")),
        invalidate("cache:catalog:categories:*"),
        invalidate("cache:*:catalog:categories:*"),
        invalidate(buildKey("catalog", "productList", "*")),
        invalidate(buildKey("catalog", "product", "*")),
        invalidate(buildKey("experience", "hero", "*")), // Home / header page blocks show category names and pictures
      ]);
    } catch (cacheErr) {
      logger.error("Cache invalidation error", { scope: "bulkCategory", error: cacheErr });
    }

    const pub = publicPlan(plan, outcome);
    const rowsFailed = pub.rows.filter((r) => r.status === "error").length;
    return handleResponse(res, 200, "Category upload finished", {
      ...pub,
      summary: { ...pub.summary, created: outcome.created, failed: outcome.failed, errors: rowsFailed },
    });
  } catch (error) {
    logger.error("Bulk category commit error", { scope: "bulkCategory", error });
    return handleResponse(res, error.statusCode || 500, error.message || "Could not save the file.");
  } finally {
    committing = false;
  }
};

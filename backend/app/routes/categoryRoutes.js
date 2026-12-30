import express from "express";
import {
    getCategories,
    createCategory,
    updateCategory,
    deleteCategory
} from "../controller/categoryController.js";
import {
    listProductForms,
    createProductForm,
    updateProductForm,
    deleteProductForm,
    restoreProductForm
} from "../controller/productFormController.js";
import { downloadTemplate, previewBulk, commitBulk } from "../controller/bulkCategoryController.js";
import { verifyToken, allowRoles } from "../middleware/authMiddleware.js";
import multer from "multer";

const storage = multer.memoryStorage();
const upload = multer({ storage });

const router = express.Router();

// Cache control: Admin routes must NEVER be cached by browser/proxies.
// Public routes use short freshness with revalidation so admin edits reflect immediately.
const cacheControlMiddleware = (req, res, next) => {
  const isAdmin = Boolean(
    req.baseUrl?.includes("/admin") ||
    req.originalUrl?.includes("/admin") ||
    req.headers["x-admin-request"]
  );

  if (isAdmin) {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
  } else {
    res.set("Cache-Control", "public, max-age=15, stale-while-revalidate=30");
  }
  next();
};

router.get("/", cacheControlMiddleware, getCategories);

// Bulk upload (Excel), admin only: template, check the file, save it
const excelUpload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const singleExcel = (req, res, next) =>
    excelUpload.single("file")(req, res, (err) => {
        if (!err) return next();
        const tooBig = err.code === "LIMIT_FILE_SIZE";
        return res.status(400).json({ success: false, error: true, message: tooBig ? "The file is larger than 5 MB." : "The file could not be uploaded." });
    });
const adminOnly = [verifyToken, allowRoles("admin")];
router.get("/bulk/template", ...adminOnly, downloadTemplate);
router.post("/bulk/preview", ...adminOnly, singleExcel, previewBulk);
router.post("/bulk/commit", ...adminOnly, singleExcel, commitBulk);

// Admin only routes
router.post(
    "/",
    verifyToken,
    allowRoles("admin"),
    upload.single("image"),
    createCategory
);

// Form Builder: the list of Add Product forms a header category can use (admin only)
router.get("/product-forms", ...adminOnly, listProductForms);
router.post("/product-forms", ...adminOnly, createProductForm);
router.put("/product-forms/:formId", ...adminOnly, updateProductForm);
router.delete("/product-forms/:formId", ...adminOnly, deleteProductForm);
router.post("/product-forms/:formId/restore", ...adminOnly, restoreProductForm);

router.put(
    "/:id",
    verifyToken,
    allowRoles("admin"),
    upload.single("image"),
    updateCategory
);

router.delete(
    "/:id",
    verifyToken,
    allowRoles("admin"),
    deleteCategory
);

export default router;

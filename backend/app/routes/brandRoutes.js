import express from "express";
import multer from "multer";
import {
  listBrands,
  getBrandStore,
  adminListBrands,
  createBrand,
  updateBrand,
  deleteBrand,
} from "../controller/brandController.js";
import { verifyToken, allowRoles } from "../middleware/authMiddleware.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 2 } });
const pictures = (req, res, next) =>
  upload.fields([{ name: "logo", maxCount: 1 }, { name: "banner", maxCount: 1 }])(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    return res.status(400).json({ success: false, error: true, message: tooBig ? "A picture is larger than 5 MB." : "The picture could not be uploaded." });
  });

/** Public: /api/brands (the brand lists of the product form, the Brand Store page) */
export const publicBrandRouter = express.Router();
publicBrandRouter.get("/", listBrands);
publicBrandRouter.get("/store/:slug", getBrandStore);

/** Admin: /api/admin/brands (the Brand Master) */
export const adminBrandRouter = express.Router();
adminBrandRouter.use(verifyToken, allowRoles("admin"));
adminBrandRouter.use((req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  next();
});
adminBrandRouter.get("/", adminListBrands);
adminBrandRouter.post("/", pictures, createBrand);
adminBrandRouter.put("/:id", pictures, updateBrand);
adminBrandRouter.delete("/:id", deleteBrand);

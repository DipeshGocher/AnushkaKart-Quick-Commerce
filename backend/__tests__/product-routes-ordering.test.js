import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const mockGetProducts = jest.fn((req, res) => res.status(200).json({ route: "list" }));
const mockGetHeaderProducts = jest.fn((req, res) => res.status(200).json({ route: "header-products" }));
const mockGetProductById = jest.fn((req, res) =>
  res.status(200).json({ route: "by-id", id: req.params.id }),
);
const mockGetSellerProducts = jest.fn((req, res) =>
  res.status(200).json({ route: "seller-me" }),
);

jest.unstable_mockModule("../app/controller/productController.js", () => ({
  getProducts: mockGetProducts,
  getHeaderProducts: mockGetHeaderProducts,
  getSellerProducts: mockGetSellerProducts,
  createProduct: jest.fn((req, res) => res.status(201).json({})),
  updateProduct: jest.fn((req, res) => res.status(200).json({})),
  deleteProduct: jest.fn((req, res) => res.status(200).json({})),
  getProductById: mockGetProductById,
  getModerationProducts: jest.fn((req, res) => res.status(200).json({})),
  approveProduct: jest.fn((req, res) => res.status(200).json({})),
  rejectProduct: jest.fn((req, res) => res.status(200).json({})),
  bulkDeleteProducts: jest.fn((req, res) => res.status(200).json({})),
}));

const mockBulkTemplate = jest.fn((req, res) => res.status(200).json({ route: "bulk-template" }));
const mockBulkPreview = jest.fn((req, res) => res.status(200).json({ route: "bulk-preview" }));
jest.unstable_mockModule("../app/controller/bulkProductController.js", () => ({
  downloadTemplate: mockBulkTemplate,
  previewBulk: mockBulkPreview,
  commitBulk: jest.fn((req, res) => res.status(200).json({ route: "bulk-commit" })),
}));

jest.unstable_mockModule("../app/controller/stockController.js", () => ({
  adjustStock: jest.fn((req, res) => res.status(200).json({})),
  getStockHistory: jest.fn((req, res) => res.status(200).json({})),
  updatePrices: jest.fn((req, res) => res.status(200).json({})),
}));

jest.unstable_mockModule("../app/middleware/authMiddleware.js", () => ({
  verifyToken: (req, _res, next) => {
    req.user = { id: "seller-1", role: "seller" };
    next();
  },
  allowRoles: () => (_req, _res, next) => next(),
  optionalVerifyToken: (_req, _res, next) => next(),
  requireApprovedSeller: (_req, _res, next) => next(),
}));

const productRoutes = (await import("../app/routes/productRoutes.js")).default;

describe("product routes ordering", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("bulk upload routes are reachable and not shadowed by /:id", async () => {
    const app = express();
    app.use("/products", productRoutes);
    const t = await request(app).get("/products/bulk/template");
    expect(t.body.route).toBe("bulk-template");
    const p = await request(app).post("/products/bulk/preview").attach("file", Buffer.from("PK"), "x.xlsx");
    expect(p.body.route).toBe("bulk-preview");
    expect(mockGetProductById).not.toHaveBeenCalled();
  });

  test("GET /seller/me is not shadowed by dynamic /:id route", async () => {
    const app = express();
    app.use("/products", productRoutes);

    const response = await request(app).get("/products/seller/me");
    expect(response.statusCode).toBe(200);
    expect(response.body.route).toBe("seller-me");
    expect(mockGetSellerProducts).toHaveBeenCalledTimes(1);
    expect(mockGetProductById).not.toHaveBeenCalled();
  });

  test("GET /header-products is not shadowed by dynamic /:id route", async () => {
    const app = express();
    app.use("/products", productRoutes);

    const response = await request(app).get("/products/header-products");
    expect(response.statusCode).toBe(200);
    expect(response.body.route).toBe("header-products");
    expect(mockGetHeaderProducts).toHaveBeenCalledTimes(1);
    expect(mockGetProductById).not.toHaveBeenCalled();
  });

  test("GET /:id still resolves product detail handler", async () => {
    const app = express();
    app.use("/products", productRoutes);

    const response = await request(app).get("/products/abc123");
    expect(response.statusCode).toBe(200);
    expect(response.body.route).toBe("by-id");
    expect(response.body.id).toBe("abc123");
    expect(mockGetProductById).toHaveBeenCalledTimes(1);
  });
});

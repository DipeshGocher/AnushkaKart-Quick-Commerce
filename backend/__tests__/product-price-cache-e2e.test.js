import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";

import Category from "../app/models/category.js";
import Product from "../app/models/product.js";
import Seller from "../app/models/seller.js";

process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "price-cache-e2e-secret";

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/** REAL MongoDB. Runs only with RUN_E2E_TESTS=true and MONGO_URI_E2E, in a database that is dropped at the end. */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("product page after a price change - real DB", () => {
  let app;
  let product;
  let token;

  const page = (idOrSlug) => request(app).get(`/api/products/${idOrSlug}`);
  const pagePrice = async (idOrSlug) => (await page(idOrSlug)).body.result.variants[0].salePrice;

  beforeAll(async () => {
    app = express();
    app.use(express.json());
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `price_cache_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));

    const header = await Category.create({ name: "Mobile", slug: "mobile", type: "header", status: "active" });
    const category = await Category.create({ name: "Phones", slug: "phones", type: "category", parentId: header._id, status: "active" });
    const subcategory = await Category.create({ name: "Android", slug: "android", type: "subcategory", parentId: category._id, status: "active" });
    const seller = await Seller.create({
      name: "S", email: "s@example.com", phone: "9100000001", password: "Password@123",
      shopName: "Shop", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved",
      location: { type: "Point", coordinates: [75.87, 22.71] },
    });
    product = await Product.create({
      name: "Moto G37", slug: "motorola", sku: "m1", description: "x", price: 30499, salePrice: 17500, stock: 3,
      status: "active", sellerId: seller._id, headerId: header._id, categoryId: category._id, subcategoryId: subcategory._id,
      variants: [{ name: "Blue", sku: "m1", price: 30499, salePrice: 17500, stock: 1 }],
    });
    token = jwt.sign({ id: String(seller._id), role: "seller" }, process.env.JWT_SECRET);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it("shows the new price at once, opened by name or by id, the same as the list", async () => {
    // both are read first, so a remembered copy exists when the price changes
    expect(await pagePrice("motorola")).toBe(17500);
    expect(await pagePrice(product._id)).toBe(17500);

    const change = await request(app)
      .patch(`/api/products/${product._id}/prices`)
      .set("Authorization", `Bearer ${token}`)
      .send({ variants: [{ variantId: String(product.variants[0]._id), price: 30499, salePrice: 18500 }] });
    expect(change.status).toBe(200);

    expect(await pagePrice("motorola")).toBe(18500);
    expect(await pagePrice(product._id)).toBe(18500);
    const list = await request(app).get("/api/products").query({ search: "Moto" });
    expect(list.body.result.items[0].variants[0].salePrice).toBe(18500);
  });

  it("says not found for a name that does not exist", async () => {
    expect((await page("no-such-product")).status).toBe(404);
  });
});

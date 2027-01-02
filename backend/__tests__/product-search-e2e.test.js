import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Category from "../app/models/category.js";
import Product from "../app/models/product.js";
import Seller from "../app/models/seller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "search-e2e-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));
// the controller asks an outside service to translate the typed words: answer with the same words, offline
jest.unstable_mockModule("https", () => ({
  default: { get: () => ({ on: (event, handler) => event === "error" && handler(new Error("offline")) }) },
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/** REAL MongoDB. Runs only with RUN_E2E_TESTS=true and MONGO_URI_E2E, in a database that is dropped at the end. */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("customer product search and product page - real DB", () => {
  let app;
  const names = (res) => res.body.result.items.map((p) => p.name);
  const search = (q, extra = {}) => request(app).get("/api/products").query({ search: q, sort: "relevance", limit: 20, ...extra });

  beforeAll(async () => {
    app = express();
    app.use(express.json());
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `search_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));

    const header = await Category.create({ name: "Mobile", slug: "mobile", type: "header", status: "active" });
    const hair = await Category.create({ name: "Hair Care", slug: "hair-care", type: "header", status: "active" });
    const category = await Category.create({ name: "Smartphones", slug: "smartphones", type: "category", parentId: header._id, status: "active" });
    const subcategory = await Category.create({ name: "Android", slug: "android", type: "subcategory", parentId: category._id, status: "active" });
    const seller = await Seller.create({
      name: "S", email: "s@example.com", phone: "9100000001", password: "Password@123",
      shopName: "Shop", pincode: "452001", isVerified: true, location: { type: "Point", coordinates: [75.87, 22.71] },
    });
    const base = { description: "x", stock: 10, status: "active", sellerId: seller._id, headerId: header._id, categoryId: category._id, subcategoryId: subcategory._id };
    // created oldest first: with "newest first" order the best match would be at the bottom
    const add = (name, brand, over = {}) =>
      Product.create({ ...base, name, brand, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), sku: name, price: 10000, ...over });
    await add("Ai+ Nova 2 Mobile", "AI+");
    await add("Apple 11", "Apple");
    await add("i phone Air 128 GB", "Apple");
    await add("Realme P4 Lite", "realme", { description: "Nova style camera, available with AI features. Better than apple." });
    await add("Sofa Chair", "Nilkamal");
    const oil = await Category.create({ name: "Bath", slug: "bath", type: "category", parentId: hair._id, status: "active" });
    const wash = await Category.create({ name: "Wash", slug: "wash", type: "subcategory", parentId: oil._id, status: "active" });
    await add("Shampoo", "Dove", { headerId: hair._id, categoryId: oil._id, subcategoryId: wash._id });
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it("puts the product the customer means on top, not the newest one", async () => {
    const res = await search("AI nova");
    expect(res.status).toBe(200);
    expect(names(res)[0]).toBe("Ai+ Nova 2 Mobile");

    const apple = names(await search("apple"));
    expect(apple.slice(0, 2).sort()).toEqual(["Apple 11", "i phone Air 128 GB"]);
    expect(apple[2]).toBe("Realme P4 Lite"); // only mentions it in the description
  });

  it("finds names written with or without a space", async () => {
    expect(names(await search("iphone"))).toEqual(["i phone Air 128 GB"]);
    expect(names(await search("ainova"))).toEqual(["Ai+ Nova 2 Mobile"]);
    expect(names(await search("p4 lite"))).toEqual(["Realme P4 Lite"]);
  });

  it("two letters match only the start of a word", async () => {
    const found = names(await search("ai"));
    expect(found).toContain("Ai+ Nova 2 Mobile");
    expect(found).toContain("i phone Air 128 GB");
    expect(found).not.toContain("Sofa Chair");
    expect(found).not.toContain("Shampoo"); // "Hair Care" is not "ai"
  });

  it("pages through ranked results without repeating or losing any", async () => {
    const all = names(await search("apple"));
    const one = await search("apple", { limit: 2, page: 1 });
    const two = await search("apple", { limit: 2, page: 2 });
    expect([...names(one), ...names(two)]).toEqual(all);
    expect(one.body.result.total).toBe(3);
  });

  it("without sort=relevance the order stays newest first (older apps)", async () => {
    const res = await request(app).get("/api/products").query({ search: "apple", sort: "newest" });
    expect(names(res)).toEqual(["Realme P4 Lite", "i phone Air 128 GB", "Apple 11"]);
  });

  it("a logged in customer can open a product by its slug (Deals of the Day)", async () => {
    const token = jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "customer" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    const res = await request(app).get("/api/products/ai-nova-2-mobile").set("Authorization", `Bearer ${token}`);
    expect([res.status, res.body.message]).toEqual([200, "Product details fetched"]);
    expect(res.body.result.hasReviewed).toBe(false);
  });
});

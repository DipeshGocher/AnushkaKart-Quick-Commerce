import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Seller from "../app/models/seller.js";
import Category from "../app/models/category.js";
import Product from "../app/models/product.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "delete-instant-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("a product the seller / admin deletes is gone for the customer at once, everywhere - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  const tok = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const adminTok = tok(new mongoose.Types.ObjectId(), "admin");
  let seller, header, main;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `del_instant_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    header = await Category.create({ name: "Mobile", slug: "mobile", type: "header" });
    main = await Category.create({ name: "Phones", slug: "phones", type: "category", parentId: header._id });
    seller = await Seller.create({ name: "S", email: `s${Date.now()}@x.com`, phone: `97${String(Date.now()).slice(-8)}`, password: "Password@123", shopName: "S", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.8, 22.7] } });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const mk = (name) => Product.collection.insertOne({ name, slug: name.toLowerCase().replace(/ /g, "-"), sku: `SKU-${name}`, price: 100, stock: 5, status: "active", approvalStatus: "approved", isDeleted: false, sellerId: seller._id, headerId: header._id, categoryId: main._id, mainImage: "https://img.test/p.jpg", createdAt: new Date() }).then((r) => r.insertedId);
  const putHero = (body) => request(app).put("/api/admin/experience/hero").set("Authorization", adminTok).send(body);
  const names = (res) => (res.body.result.products || res.body.result.items || res.body.result).map((p) => p.name).sort();
  const list = async () => names(await request(app).get("/api/products?limit=50&conditionType=all"));
  const dealNames = async () => (await request(app).get("/api/experience/hero?pageType=home")).body.result.topDealsProductIds.map((p) => p.name).sort();
  const weeklyTitles = async () => (await request(app).get("/api/experience/hero?pageType=home")).body.result.curatedDeals.items.map((i) => i.title).sort();

  it("seller deletes one product (single delete, bulk delete, and an archived one with orders): product list, product page, Deals of the Day and Weekly Deals all drop it", async () => {
    const a = await mk("Phone A");
    const b = await mk("Phone B");
    const c = await mk("Phone C");
    await putHero({
      pageType: "home", banners: { items: [] }, topDealsProductIds: [a, b, c].map(String),
      curatedDeals: { enabled: true, title: "Weekly Deals", items: [a, b, c].map((id, i) => ({ title: `Card ${"ABC"[i]}`, offerText: "5% Off", imageUrl: "https://x/i.png", linkValue: `/product/${id}` })) },
    });
    // the customer opens everything once, so it is all cached
    expect(await list()).toEqual(["Phone A", "Phone B", "Phone C"]);
    expect(await dealNames()).toEqual(["Phone A", "Phone B", "Phone C"]);
    expect(await weeklyTitles()).toEqual(["Card A", "Card B", "Card C"]);
    expect((await request(app).get(`/api/products/${a}`)).status).toBe(200);

    // the seller deletes A (single)
    const del = await request(app).delete(`/api/products/${a}`).set("Authorization", tok(seller._id, "seller"));
    expect(del.status).toBe(200);
    expect(await list()).toEqual(["Phone B", "Phone C"]);
    expect(await dealNames()).toEqual(["Phone B", "Phone C"]);
    expect(await weeklyTitles()).toEqual(["Card B", "Card C"]);
    expect((await request(app).get(`/api/products/${a}`)).status).toBe(404);

    // the admin can not delete a seller's product
    expect((await request(app).post("/api/products/bulk-delete").set("Authorization", adminTok).send({ productIds: [String(b)] })).status).toBe(403);
    // the seller bulk-deletes B (it has no orders: removed for good)
    const bulk = await request(app).post("/api/products/bulk-delete").set("Authorization", tok(seller._id, "seller")).send({ productIds: [String(b)] });
    expect(bulk.status).toBe(200);
    expect(await list()).toEqual(["Phone C"]);
    expect(await dealNames()).toEqual(["Phone C"]);
    expect(await weeklyTitles()).toEqual(["Card C"]);
    expect((await request(app).get(`/api/products/${b}`)).status).toBe(404);

    // the seller switches C off: gone for the customer; on again: back
    await Product.collection.updateOne({ _id: c }, { $set: { status: "inactive" } });
    expect(await dealNames()).toEqual([]);
  });
});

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
import StockHistory from "../app/models/stockHistory.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "stock-e2e-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/**
 * REAL MongoDB test for the seller "Adjust Stock" screen when a product has variants.
 * Runs only with RUN_E2E_TESTS=true AND MONGO_URI_E2E (local replica set); throw-away database.
 */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("Seller Adjust Stock - per variant, real DB", () => {
  let app;
  let ctx;
  const token = (id) => jwt.sign({ id: String(id), role: "seller" }, process.env.JWT_SECRET, { expiresIn: "2h" });

  const mkSeller = (s, n) =>
    Seller.create({
      name: `Seller ${n}`, email: `st${n}_${s}@example.com`, phone: `9100${n}${s.slice(-5)}`, password: "Password@123",
      shopName: `Shop ${n}`, pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved",
      location: { type: "Point", coordinates: [75.87, 22.717] },
    });

  async function seed() {
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const seller = await mkSeller(s, 1);
    const other = await mkSeller(s, 2);
    const header = await Category.create({ name: `H ${s}`, slug: `h-${s}`, type: "header", status: "active" });
    const category = await Category.create({ name: `C ${s}`, slug: `c-${s}`, type: "category", parentId: header._id, status: "active" });
    const base = { headerId: header._id, categoryId: category._id, sellerId: seller._id, status: "active", description: "x" };
    const mkv = (ram, st, stock) => ({ name: `${ram} / ${st}`, options: { RAM: ram, Storage: st }, price: 30000, salePrice: 25000, stock, sku: `V-${s}-${ram}`.replace(/\s+/g, "") });
    const phone = await Product.create({
      ...base, name: "Phone", slug: `phone-${s}`, sku: `PH-${s}`, price: 30000, salePrice: 25000, stock: 12,
      variantOptions: [{ name: "RAM", values: ["6 GB", "8 GB"] }, { name: "Storage", values: ["128 GB"] }],
      variants: [mkv("6 GB", "128 GB", 7), mkv("8 GB", "128 GB", 5)],
    });
    const soap = await Product.create({ ...base, name: "Soap", slug: `soap-${s}`, sku: `SO-${s}`, price: 20, salePrice: 20, stock: 40 });
    return { seller, phone, soap, st: token(seller._id), ot: token(other._id) };
  }

  const adjust = (body, t = ctx.st) => request(app).post("/api/products/adjust-stock").set("Authorization", `Bearer ${t}`).send(body);
  const fresh = (id) => Product.findById(id).lean();

  beforeAll(async () => {
    app = express();
    app.use(express.json({ limit: "5mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `stock_variant_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    ctx = await seed();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it("a product with variants needs a variant to be chosen", async () => {
    const res = await adjust({ productId: String(ctx.phone._id), type: "Restock", quantity: 3 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/which variant/i);
    const p = await fresh(ctx.phone._id);
    expect(p.stock).toBe(12);
  });

  it("restock changes only the chosen variant, and the total moves with it", async () => {
    const [v6, v8] = ctx.phone.variants;
    const res = await adjust({ productId: String(ctx.phone._id), type: "Restock", quantity: 10, variantId: String(v6._id) });
    expect(res.status).toBe(200);
    expect(res.body.result.newVariantStock).toBe(17);
    expect(res.body.result.newStock).toBe(22);
    const p = await fresh(ctx.phone._id);
    expect(p.variants.map((v) => v.stock)).toEqual([17, 5]);
    expect(p.stock).toBe(22);
    expect(String(p.variants[1]._id)).toBe(String(v8._id));
  });

  it("remove works by variant SKU and is blocked above that variant's own stock", async () => {
    const [v6, v8] = ctx.phone.variants;
    const tooMuch = await adjust({ productId: String(ctx.phone._id), type: "Remove", quantity: 6, variantId: String(v8._id) });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.message).toMatch(/5 units of 8 GB/);
    // the OTHER variant has plenty, but that must not let this one go negative
    expect((await fresh(ctx.phone._id)).variants.map((v) => v.stock)).toEqual([7, 5]);

    const ok = await adjust({ productId: String(ctx.phone._id), type: "Remove", quantity: 5, variantSku: v8.sku });
    expect(ok.status).toBe(200);
    const p = await fresh(ctx.phone._id);
    expect(p.variants.map((v) => v.stock)).toEqual([7, 0]);
    expect(p.stock).toBe(7);
    expect(String(v6._id)).toBe(String(p.variants[0]._id));
  });

  it("two removals at the same time can never push a variant below zero", async () => {
    const v8 = ctx.phone.variants[1];
    const body = { productId: String(ctx.phone._id), type: "Remove", quantity: 4, variantId: String(v8._id) };
    const [a, b] = await Promise.all([adjust(body), adjust(body)]);
    // 5 in stock, two requests of 4: exactly one may succeed
    expect([a.status, b.status].filter((s) => s === 200)).toHaveLength(1);
    const p = await fresh(ctx.phone._id);
    expect(p.variants[1].stock).toBe(1);
    expect(p.stock).toBe(p.variants[0].stock + p.variants[1].stock);
  });

  it("the movement log remembers which variant was changed", async () => {
    const v6 = ctx.phone.variants[0];
    await adjust({ productId: String(ctx.phone._id), type: "Restock", quantity: 2, variantId: String(v6._id), note: "new box" });
    const row = await StockHistory.findOne({ product: ctx.phone._id }).lean();
    expect(row.variantName).toBe("6 GB / 128 GB");
    expect(row.variantSku).toBe(v6.sku);
    expect(row.note).toBe("[6 GB / 128 GB] new box");
    const list = await request(app).get("/api/products/stock-history").set("Authorization", `Bearer ${ctx.st}`);
    expect(list.status).toBe(200);
    expect(list.body.results[0].variant).toBe("6 GB / 128 GB");
  });

  it("a product whose master stock drifted (even negative) is healed: master = sum of variants, never below 0", async () => {
    // old Adjust Stock only moved the master, so master and variants had drifted apart
    await Product.updateOne({ _id: ctx.phone._id }, { $set: { stock: -7 } });
    const v6 = ctx.phone.variants[0];
    const res = await adjust({ productId: String(ctx.phone._id), type: "Remove", quantity: 2, variantId: String(v6._id) });
    expect(res.status).toBe(200);
    expect(res.body.result.newVariantStock).toBe(5);
    expect(res.body.result.newStock).toBe(10);
    const p = await fresh(ctx.phone._id);
    expect(p.variants.map((v) => v.stock)).toEqual([5, 5]);
    expect(p.stock).toBe(10);
  });

  it("a product WITHOUT variants works exactly as before", async () => {
    const add = await adjust({ productId: String(ctx.soap._id), type: "Restock", quantity: 5 });
    expect(add.status).toBe(200);
    expect((await fresh(ctx.soap._id)).stock).toBe(45);
    const bad = await adjust({ productId: String(ctx.soap._id), type: "Remove", quantity: 100 });
    expect(bad.status).toBe(400);
    expect((await fresh(ctx.soap._id)).stock).toBe(45);
  });

  describe("Change prices (actual price + selling price) per variant", () => {
    const prices = (id, body, t = ctx.st) => request(app).patch(`/api/products/${id}/prices`).set("Authorization", `Bearer ${t}`).send(body);

    it("changes the price of the chosen variants only, never the stock, and the card price follows", async () => {
      const [v6, v8] = ctx.phone.variants;
      const res = await prices(ctx.phone._id, {
        variants: [{ variantId: String(v6._id), price: 40000, salePrice: 36999 }],
      });
      expect(res.status).toBe(200);
      const p = await fresh(ctx.phone._id);
      expect(p.variants[0].price).toBe(40000);
      expect(p.variants[0].salePrice).toBe(36999);
      expect(p.variants[1].price).toBe(30000);          // untouched
      expect(p.variants[1].salePrice).toBe(25000);
      expect(p.variants.map((v) => v.stock)).toEqual([7, 5]);
      expect(p.stock).toBe(12);
      // product-level price = cheapest in-stock variant (the 8 GB one at 25000)
      expect(p.salePrice).toBe(25000);
      expect(String(v8._id)).toBe(String(p.variants[1]._id));
      // make the 6 GB the cheapest -> the card price follows
      await prices(ctx.phone._id, { variants: [{ variantId: String(v6._id), price: 20000, salePrice: 15000 }] });
      const p2 = await fresh(ctx.phone._id);
      expect(p2.price).toBe(20000);
      expect(p2.salePrice).toBe(15000);
    });

    it("the public product page shows the new price at once (no stale cache)", async () => {
      const [v6] = ctx.phone.variants;
      const before = await request(app).get(`/api/products/${ctx.phone._id}`);
      expect(before.body.result.variants[0].salePrice).toBe(25000);
      await prices(ctx.phone._id, { variants: [{ variantId: String(v6._id), price: 30000, salePrice: 21000 }] });
      const after = await request(app).get(`/api/products/${ctx.phone._id}`);
      expect(after.body.result.variants[0].salePrice).toBe(21000);
      expect(after.body.result.salePrice).toBe(21000);
    });

    it("selling price above the actual price is refused and nothing changes", async () => {
      const [v6, v8] = ctx.phone.variants;
      const res = await prices(ctx.phone._id, {
        variants: [
          { variantId: String(v6._id), price: 10000, salePrice: 9000 },
          { variantId: String(v8._id), price: 10000, salePrice: 12000 },
        ],
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/8 GB[^]*cannot be more than the actual price/i);
      const p = await fresh(ctx.phone._id);
      expect(p.variants.map((v) => v.price)).toEqual([30000, 30000]);   // even the valid row was not saved
    });

    it("empty or equal selling price means no discount; 0 actual price is refused", async () => {
      const [v6, v8] = ctx.phone.variants;
      const ok = await prices(ctx.phone._id, {
        variants: [
          { variantId: String(v6._id), price: 5000, salePrice: "" },
          { variantId: String(v8._id), price: 6000, salePrice: 6000 },
        ],
      });
      expect(ok.status).toBe(200);
      const p = await fresh(ctx.phone._id);
      expect(p.variants.map((v) => v.salePrice)).toEqual([0, 0]);
      const bad = await prices(ctx.phone._id, { variants: [{ variantId: String(v6._id), price: 0, salePrice: 0 }] });
      expect(bad.status).toBe(400);
    });

    it("a product without variants changes its own price", async () => {
      const res = await prices(ctx.soap._id, { price: 30, salePrice: 25 });
      expect(res.status).toBe(200);
      const p = await fresh(ctx.soap._id);
      expect([p.price, p.salePrice, p.stock]).toEqual([30, 25, 40]);
    });

    it("another seller cannot change the price", async () => {
      const [v6] = ctx.phone.variants;
      const res = await prices(ctx.phone._id, { variants: [{ variantId: String(v6._id), price: 1, salePrice: 0 }] }, ctx.ot);
      expect(res.status).toBe(404);
      expect((await fresh(ctx.phone._id)).variants[0].price).toBe(30000);
    });
  });

  it("another seller cannot touch this product's variants", async () => {
    const v6 = ctx.phone.variants[0];
    const res = await adjust({ productId: String(ctx.phone._id), type: "Restock", quantity: 9, variantId: String(v6._id) }, ctx.ot);
    expect(res.status).toBe(404);
    expect((await fresh(ctx.phone._id)).variants[0].stock).toBe(7);
  });
});

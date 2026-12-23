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
import { checkGroceryProduct, parsePackSize } from "../app/services/product/brandAndFormRules.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "grocery-form-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));
const media = { count: 0 };
const realMedia = await import("../app/services/mediaService.js");
jest.unstable_mockModule("../app/services/mediaService.js", () => ({
  ...realMedia,
  default: realMedia.default,
  uploadToCloudinary: jest.fn(async (buffer, folder) => {
    media.count += 1;
    return `https://cdn.test/${folder}/${media.count}.jpg`;
  }),
}));
const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(180000);

/* ------------------------------------------------------------------ the rules alone (no database) */
describe("grocery pack size and rules", () => {
  it("reads a pack size", () => {
    expect(parsePackSize("500 g")).toMatchObject({ amount: 500, unit: "g" });
    expect(parsePackSize("1 kg")).toMatchObject({ amount: 1, unit: "kg" });
    expect(parsePackSize("1.5 L")).toMatchObject({ amount: 1.5, unit: "L" });
    expect(parsePackSize("abc")).toBeFalsy();
    expect(parsePackSize("0 kg")).toBeFalsy();
    expect(parsePackSize("5 parsec")).toBeFalsy();
  });
  const good = { variantOptions: [{ name: "Quantity", values: ["1 kg"] }], variants: [{ options: { Quantity: "1 kg" }, price: 80, salePrice: 75, stock: 3 }] };
  it("a good product passes", () => expect(() => checkGroceryProduct(good)).not.toThrow());
  it("is refused without the Quantity option, without a variant, with a wrong option name", () => {
    expect(() => checkGroceryProduct({ ...good, variantOptions: [] })).toThrow(/pack size/i);
    expect(() => checkGroceryProduct({ ...good, variantOptions: [{ name: "Size", values: ["L"] }] })).toThrow(/pack size/i);
    expect(() => checkGroceryProduct({ ...good, variantOptions: [...good.variantOptions, { name: "Color", values: ["a"] }] })).toThrow();
    expect(() => checkGroceryProduct({ ...good, variants: [] })).toThrow(/at least one/i);
  });
});

/* ------------------------------------------------------------------ real DB */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);
const PHOTO = "https://img.test/photo.jpg";

(RUN ? describe : describe.skip)("Grocery form - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  let seller, groHdr, stdHdr, mobHdr, flour, other, otherCat, mobCat;
  let n = 0;
  const tok = (id) => `Bearer ${jwt.sign({ id: String(id), role: "seller" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const adminTok = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `grocery_form_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    n += 1;
    seller = await Seller.create({ name: "Kirana", email: `g${Date.now()}${n}@x.com`, phone: `97${String(Date.now()).slice(-6)}${n}0`.slice(0, 10), password: "Password@123", shopName: "Kirana", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.8, 22.7] } });
    groHdr = await Category.create({ name: "Grocery", slug: "grocery", type: "header", adminCommissionValue: 10, productFormType: "grocery" });
    stdHdr = await Category.create({ name: "Fashion", slug: "fashion", type: "header", adminCommissionValue: 10 });
    mobHdr = await Category.create({ name: "Mobiles", slug: "mobiles", type: "header", adminCommissionValue: 2, productFormType: "mobile" });
    flour = await Category.create({ name: "Atta", slug: "atta", type: "category", parentId: groHdr._id });
    other = await Category.create({ name: "Shirts", slug: "shirts", type: "category", parentId: stdHdr._id });
    otherCat = other;
    mobCat = await Category.create({ name: "Phones", slug: "phones", type: "category", parentId: mobHdr._id });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const AXES = [{ name: "Quantity", values: ["500 g", "1 kg"], hasImages: false }];
  const VARS = [
    { options: { Quantity: "500 g" }, price: 45, salePrice: 42, stock: 10 },
    { options: { Quantity: "1 kg" }, price: 81, salePrice: 79, stock: 20 },
  ];
  const fields = (over = {}) => ({
    name: "Aashirvaad Atta", headerId: String(groHdr._id), categoryId: String(flour._id),
    variantOptions: JSON.stringify(AXES), variants: JSON.stringify(VARS),
    specifications: JSON.stringify([{ key: "Diet", value: "Veg" }]),
    mainImage: PHOTO, weight: "1000 g", length: "20", breadth: "10", height: "8", ...over,
  });
  const post = (f, who = seller) => {
    const r = request(app).post("/api/products").set("Authorization", tok(who._id));
    for (const [k, v] of Object.entries(f)) if (v !== undefined) r.field(k, v);
    return r;
  };
  const put = (id, f, who = seller) => {
    const r = request(app).put(`/api/products/${id}`).set("Authorization", tok(who._id));
    for (const [k, v] of Object.entries(f)) if (v !== undefined) r.field(k, v);
    return r;
  };
  const create = async (over) => {
    const res = await post(fields(over));
    expect(res.status).toBe(201);
    return res.body.result;
  };

  describe("1. admin makes a header a Grocery header", () => {
    it("saves productFormType grocery, and back", async () => {
      const res = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Kirana Zone").field("slug", "kirana-zone").field("type", "header").field("productFormType", "grocery");
      expect(res.status).toBe(201);
      const h = await Category.findOne({ slug: "kirana-zone" }).lean();
      expect(h.productFormType).toBe("grocery");
      const back = await request(app).put(`/api/admin/categories/${h._id}`).set("Authorization", adminTok).field("productFormType", "standard");
      expect(back.status).toBe(200);
      expect((await Category.findById(h._id).lean()).productFormType).toBe("standard");
    });
    it("a category (not a header) can not be grocery form", async () => {
      const res = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Rice").field("slug", "rice").field("type", "category").field("parentId", String(groHdr._id)).field("productFormType", "grocery");
      expect(res.status).toBe(201);
      expect((await Category.findOne({ slug: "rice" }).lean()).productFormType).toBe("standard");
    });
  });

  describe("1b. promise badges are a symbol only", () => {
    it("a badge sent with only a symbol is saved with the name of the symbol as its heading (add and edit)", async () => {
      const res = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Badge Zone").field("slug", "badge-zone").field("type", "header")
        .field("trustBadges", JSON.stringify([{ icon: "cod" }, { icon: "warranty" }, { icon: "return" }, { icon: "quality" }]));
      expect(res.status).toBe(201);
      const h = await Category.findOne({ slug: "badge-zone" }).lean();
      expect(h.trustBadges.map((b) => b.icon + ":" + b.title)).toEqual(["cod:Cash on Delivery", "warranty:Warranty", "return:Easy Return"]); // max 3
      const up = await request(app).put(`/api/admin/categories/${h._id}`).set("Authorization", adminTok)
        .field("trustBadges", JSON.stringify([{ icon: "truck" }, { icon: "ban", title: "No returns here" }]));
      expect(up.status).toBe(200);
      const h2 = await Category.findById(h._id).lean();
      expect(h2.trustBadges.map((b) => b.icon + ":" + b.title)).toEqual(["truck:Doorstep Delivery", "ban:No returns here"]);
    });
    it("delivery mode is saved from the dropdown values", async () => {
      const res = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Fresh").field("slug", "fresh").field("type", "header").field("deliveryMode", "quick_only");
      expect(res.status).toBe(201);
      expect((await Category.findOne({ slug: "fresh" }).lean()).deliveryMode).toBe("quick_only");
    });
  });

  describe("2. seller adds a grocery product", () => {
    it("creates with pack sizes, not returnable by default, condition new", async () => {
      const p = await create();
      const row = await Product.findById(p._id).lean();
      expect(row.variantOptions.map((a) => a.name)).toEqual(["Quantity"]);
      expect(row.variants).toHaveLength(2);
      expect(row.variants.map((v) => v.options.Quantity ?? v.options.get?.("Quantity")).sort()).toEqual(["1 kg", "500 g"]);
      expect(row.isReturnable).toBe(false);
      expect(row.conditionType).toBe("new");
      expect(row.specifications.find((s) => s.key === "Diet").value).toBe("Veg");
    });
    it("every pack keeps its own photos; the ticked new photo is the front photo; old product photos are cleared", async () => {
      const png = Buffer.from("89504e470d0a1a0a", "hex");
      const r = post(fields({ mainImage: undefined, mainPhotoField: "variantImage_1_1", galleryImages: "[]" }));
      r.attach("variantImage_0_0", png, "a.png").attach("variantImage_1_0", png, "b.png").attach("variantImage_1_1", png, "c.png");
      const res = await r;
      expect(res.status).toBe(201);
      const row = await Product.findById(res.body.result._id).lean();
      const by = (q) => row.variants.find((v) => (v.options.Quantity ?? v.options.get?.("Quantity")) === q);
      expect(by("500 g").images).toHaveLength(1);
      expect(by("1 kg").images).toHaveLength(2);
      expect(row.mainImage).toBe(by("1 kg").images[1]); // the ticked photo
      expect(row.galleryImages).toEqual([]);
      // edit: keep the saved link of 500 g, drop the 1 kg photos, add one new photo to 1 kg
      const keep = by("500 g").images;
      const vars = [{ options: { Quantity: "500 g" }, price: 45, salePrice: 42, stock: 10, images: keep }, { options: { Quantity: "1 kg" }, price: 81, salePrice: 79, stock: 20, images: [] }];
      const up = put(row._id, fields({ mainImage: keep[0], galleryImages: "[]", variants: JSON.stringify(vars) }));
      up.attach("variantImage_1_0", png, "d.png");
      const res2 = await up;
      expect(res2.status).toBe(200);
      const row2 = await Product.findById(row._id).lean();
      const by2 = (q) => row2.variants.find((v) => (v.options.Quantity ?? v.options.get?.("Quantity")) === q);
      expect(by2("500 g").images).toEqual(keep);
      expect(by2("1 kg").images).toHaveLength(1);
      expect(row2.mainImage).toBe(keep[0]);
    });
    it("the seller may still choose returnable", async () => {
      const p = await create({ isReturnable: "true" });
      expect((await Product.findById(p._id).lean()).isReturnable).toBe(true);
    });
    it("grocery is never 'refurbished' even if the form sends it", async () => {
      const p = await create({ conditionType: "refurbished" });
      expect((await Product.findById(p._id).lean()).conditionType).toBe("new");
    });
    it.each([
      ["no Quantity option", { price: "10", stock: "2", variantOptions: JSON.stringify([]), variants: JSON.stringify([{ name: "Default", price: 10, salePrice: 9, stock: 2 }]) }, /pack size/i],
      ["a wrong option name", { variantOptions: JSON.stringify([{ name: "Size", values: ["L"] }]), variants: JSON.stringify([{ options: { Size: "L" }, price: 10, salePrice: 9, stock: 2 }]) }, /pack size/i],
      ["a pack with a bad unit", { variantOptions: JSON.stringify([{ name: "Quantity", values: ["5 parsec"] }]), variants: JSON.stringify([{ options: { Quantity: "5 parsec" }, price: 10, salePrice: 9, stock: 2 }]) }, /not a valid pack size/i],
      ["selling price above MRP", { variants: JSON.stringify([{ options: { Quantity: "500 g" }, price: 40, salePrice: 50, stock: 3 }]), variantOptions: JSON.stringify([{ name: "Quantity", values: ["500 g"] }]) }, /cannot be more/i],
      ["a half stock", { variants: JSON.stringify([{ options: { Quantity: "500 g" }, price: 40, salePrice: 30, stock: 2.5 }]), variantOptions: JSON.stringify([{ name: "Quantity", values: ["500 g"] }]) }, /must be 0 or more|whole number/i],
    ])("%s is refused", async (_l, over, msg) => {
      const res = await post(fields(over));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(msg);
      expect(await Product.countDocuments()).toBe(0);
    });
    it("a plain product with no pack sizes is refused in a grocery header", async () => {
      const res = await post({ name: "Milk", price: "50", stock: "10", headerId: String(groHdr._id), categoryId: String(flour._id), mainImage: PHOTO, weight: "500 g", length: "10", breadth: "10", height: "10" });
      expect(res.status).toBe(400);
    });
  });

  describe("3. editing", () => {
    it("price and stock of one pack can change, and a pack can be added", async () => {
      const p = await create();
      const vars = [...VARS.map((v) => ({ ...v })), { options: { Quantity: "5 kg" }, price: 380, salePrice: 350, stock: 4 }];
      vars[0].stock = 3;
      vars[1].salePrice = 70;
      const res = await put(p._id, fields({ variants: JSON.stringify(vars), variantOptions: JSON.stringify([{ name: "Quantity", values: ["500 g", "1 kg", "5 kg"] }]) }));
      expect(res.status).toBe(200);
      const row = await Product.findById(p._id).lean();
      expect(row.variants).toHaveLength(3);
      expect(row.variants.find((v) => v.name === "1 kg" || v.options?.Quantity === "1 kg").salePrice).toBe(70);
    });
    it("a bad edit is refused and nothing changes", async () => {
      const p = await create();
      const res = await put(p._id, fields({ variants: JSON.stringify([{ options: { Quantity: "1 kg" }, price: 10, salePrice: 20, stock: 1 }]), variantOptions: JSON.stringify([{ name: "Quantity", values: ["1 kg"] }]) }));
      expect(res.status).toBe(400);
      expect((await Product.findById(p._id).lean()).variants).toHaveLength(2);
    });
    it("a text-only edit (description) does not need pack sizes again", async () => {
      const p = await create();
      expect((await put(p._id, { description: "Fresh flour" })).status).toBe(200);
    });
  });

  describe("4. what the customer gets", () => {
    it("the product page has the pack sizes (variants + Quantity option)", async () => {
      const p = await create();
      const res = await request(app).get(`/api/products/${p._id}`);
      expect(res.status).toBe(200);
      expect(res.body.result.variantOptions.map((a) => a.name)).toEqual(["Quantity"]);
      expect(res.body.result.variants.map((v) => v.name).sort()).toEqual(["1 kg", "500 g"]);
      expect(res.body.result.isReturnable).toBe(false);
    });
  });

  describe("5. other forms are not changed", () => {
    it("a normal header still takes a normal product, a mobile header still needs a mobile", async () => {
      const ok = await post({ name: "Shirt", price: "500", stock: "4", headerId: String(stdHdr._id), categoryId: String(otherCat._id), mainImage: PHOTO, weight: "300 g", length: "10", breadth: "10", height: "5" });
      expect(ok.status).toBe(201);
      expect((await Product.findById(ok.body.result._id).lean()).isReturnable).toBe(true);
      const bad = await post({ name: "Phone", price: "500", stock: "4", headerId: String(mobHdr._id), categoryId: String(mobCat._id), mainImage: PHOTO, weight: "300 g", length: "10", breadth: "10", height: "5" });
      expect(bad.status).toBe(400);
    });
  });
});

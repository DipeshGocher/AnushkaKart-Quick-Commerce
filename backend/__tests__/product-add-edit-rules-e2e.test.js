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
process.env.JWT_SECRET = process.env.JWT_SECRET || "product-rules-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

// Photos are not sent to Cloudinary in the test: the mock answers with a link (or fails when told to).
const media = { fail: false, count: 0 };
const realMedia = await import("../app/services/mediaService.js");
jest.unstable_mockModule("../app/services/mediaService.js", () => ({
  ...realMedia,
  default: realMedia.default,
  uploadToCloudinary: jest.fn(async (buffer, folder) => {
    if (media.fail) throw new Error("upload failed");
    media.count += 1;
    return `https://cdn.test/${folder}/${media.count}.jpg`;
  }),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");
const { dropLegacyIndexes } = await import("../app/services/databaseIndexManager.js");

jest.setTimeout(180000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

const PHOTO = "https://img.test/photo.jpg";
const ONE_PX = { filename: "p.jpg", contentType: "image/jpeg" };

(RUN ? describe : describe.skip)("seller adds and edits a product - the rules - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  let s1, s2, grocery, mobile, dairy, milk, phones, allHdr, n = 0;
  const tok = (id, role = "seller") => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const adminTok = tok(new mongoose.Types.ObjectId(), "admin");

  const mkSeller = (name) => {
    n += 1;
    return Seller.create({ name, email: `r${Date.now()}${n}@x.com`, phone: `96${String(Date.now()).slice(-6)}${n}0`.slice(0, 10), password: "Password@123", shopName: name, pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.8, 22.7] } });
  };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `prod_rules_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    media.fail = false;
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    s1 = await mkSeller("Seller One");
    s2 = await mkSeller("Seller Two");
    grocery = await Category.create({ name: "Grocery", slug: "grocery", type: "header", adminCommissionValue: 10 });
    mobile = await Category.create({ name: "Mobile", slug: "mobile", type: "header", adminCommissionValue: 2 });
    allHdr = await Category.create({ name: "All", slug: "all", type: "header" });
    dairy = await Category.create({ name: "Dairy", slug: "dairy", type: "category", parentId: grocery._id });
    milk = await Category.create({ name: "Milk", slug: "milk", type: "subcategory", parentId: dairy._id });
    phones = await Category.create({ name: "Phones", slug: "phones", type: "category", parentId: mobile._id });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  /** POST a product as a form (like the screen). `over` replaces / adds fields; a value of undefined removes it. */
  // (the form always sends the parcel weight and box size, so the test does too)
  const base = () => ({ name: "Item", price: "100", stock: "5", headerId: String(grocery._id), categoryId: String(dairy._id), mainImage: PHOTO, weight: "500 g", length: "10", breadth: "10", height: "10" });
  const add = (who, over = {}, files = []) => {
    const r = request(app).post("/api/products").set("Authorization", who === "admin" ? adminTok : tok(who._id));
    const fields = { ...base(), ...over };
    if (who === "admin") fields.sellerId = fields.sellerId || String(s1._id);
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) r.field(k, v);
    for (const [k, buf] of files) r.attach(k, buf, ONE_PX);
    return r;
  };
  const edit = (who, id, fields, files = []) => {
    const r = request(app).put(`/api/products/${id}`).set("Authorization", who === "admin" ? adminTok : tok(who._id));
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) r.field(k, v);
    for (const [k, buf] of files) r.attach(k, buf, ONE_PX);
    return r;
  };
  const created = async (who, over, files) => {
    const res = await add(who, over, files);
    expect(res.status).toBe(201);
    return res.body.result;
  };
  const row = (id) => Product.findById(id).lean();

  /* ------------------------------------------------------------------------------ 1. categories */
  describe("header and category must be real", () => {
    it("a real category: the header is taken from its parent and saved", async () => {
      const p = await created(s1, { name: "Real", headerId: undefined });
      const saved = await row(p._id);
      expect(String(saved.headerId)).toBe(String(grocery._id));
      expect(String(saved.categoryId)).toBe(String(dairy._id));
    });

    it("only a sub-category sent: category and header are found from it", async () => {
      const p = await created(s1, { name: "Sub only", headerId: undefined, categoryId: undefined, subcategoryId: String(milk._id) });
      const saved = await row(p._id);
      expect(String(saved.subcategoryId)).toBe(String(milk._id));
      expect(String(saved.categoryId)).toBe(String(dairy._id));
      expect(String(saved.headerId)).toBe(String(grocery._id));
    });

    it.each([
      ["a made-up header and category", () => ({ headerId: String(new mongoose.Types.ObjectId()), categoryId: String(new mongoose.Types.ObjectId()) }), /category was not found/],
      ["a header sent as the category", () => ({ categoryId: String(grocery._id) }), /category was not found/],
      ["a category from another header (the cheap-commission trick)", () => ({ headerId: String(mobile._id), categoryId: String(dairy._id) }), /does not belong to the selected header/],
      ["a sub-category of another category", () => ({ categoryId: String(phones._id), subcategoryId: String(milk._id), headerId: String(mobile._id) }), /does not belong to the selected category/],
      ["a text that is not an id", () => ({ headerId: "abc", categoryId: "xyz" }), /select a category/],
    ])("refused: %s", async (_label, over, message) => {
      const res = await add(s1, { name: "Bad cat", ...over() });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(message);
      expect(await Product.countDocuments({})).toBe(0);
    });

    it("no category at all: a simple message, not a database error", async () => {
      const res = await add(s1, { headerId: undefined, categoryId: undefined });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Please select a category for this product.");
    });

    it("a switched-off category, and a category under the 'All' tab, are refused", async () => {
      await Category.updateOne({ _id: dairy._id }, { $set: { status: "inactive" } });
      const off = await add(s1, { name: "Off" });
      expect(off.status).toBe(400);
      expect(off.body.message).toMatch(/switched off/);
      const weird = await Category.create({ name: "Under All", slug: "under-all", type: "category", parentId: allHdr._id });
      const res = await add(s1, { headerId: undefined, categoryId: String(weird._id) });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/no valid header/);
    });

    it("the commission is the real header's: no product can end up without one", async () => {
      const p = await created(s1, { name: "Com" });
      expect(String((await row(p._id)).headerId)).toBe(String(grocery._id));
    });
  });

  /* ------------------------------------------------------------------------------ 2. admin-only fields */
  describe("Top Deal / Featured / status", () => {
    it("a seller cannot make his product Top Deal or Featured (create)", async () => {
      const p = await created(s1, { name: "Promo", isTopDeal: "true", isFeatured: "true", isMonthlyKit: "true", isDeleted: "true", draftReasons: JSON.stringify(["x"]) });
      const saved = await row(p._id);
      expect(saved.isTopDeal).toBe(false);
      expect(saved.isFeatured).toBe(false);
      expect(saved.isMonthlyKit).toBe(false);
      expect(saved.isDeleted).toBe(false);
      expect(saved.draftReasons).toEqual([]);
    });

    it("an admin can set Top Deal / Featured", async () => {
      const p = await created("admin", { name: "Admin promo", isTopDeal: "true", isFeatured: "true", sellerId: String(s1._id) });
      const saved = await row(p._id);
      expect(saved.isTopDeal).toBe(true);
      expect(saved.isFeatured).toBe(true);
    });

    it("a seller cannot change them when editing; an admin cannot edit a product at all", async () => {
      const p = await created(s1, { name: "Edit promo" });
      expect((await edit(s1, p._id, { name: "Edit promo", isTopDeal: "true", isFeatured: "true" })).status).toBe(200);
      let saved = await row(p._id);
      expect([saved.isTopDeal, saved.isFeatured]).toEqual([false, false]);
      expect((await edit("admin", p._id, { isTopDeal: "true" })).status).toBe(403);
      expect((await row(p._id)).isTopDeal).toBe(false);
      await Product.updateOne({ _id: p._id }, { $set: { isTopDeal: true } });
      // and an edit by the seller does not take it away
      expect((await edit(s1, p._id, { name: "Edit promo", isTopDeal: "false", price: "120" })).status).toBe(200);
      expect((await row(p._id)).isTopDeal).toBe(true);
    });

    it("status can only be Active or Draft", async () => {
      const bad = await add(s1, { name: "Weird status", status: "hacked" });
      expect(bad.status).toBe(400);
      expect(bad.body.message).toBe("Status must be Active or Draft.");
      const p = await created(s1, { name: "Draft by choice", status: "inactive" });
      expect((await row(p._id)).status).toBe("inactive");
    });
  });

  /* ------------------------------------------------------------------------------ 3. numbers */
  describe("price, sale price, stock", () => {
    it.each([
      ["price 0", { price: "0" }, "Price must be more than ₹0."],
      ["a negative price", { price: "-5" }, "Price must be more than ₹0."],
      ["a price that is not a number", { price: "abc" }, "Price must be more than ₹0."],
      ["sale price above the price", { price: "100", salePrice: "500" }, "Sale price cannot be more than the price (₹100)."],
      ["a negative sale price", { salePrice: "-1" }, "Sale price must be 0 or more (leave it empty or 0 for no discount)."],
      ["a negative stock", { stock: "-9" }, "Stock must be a whole number, 0 or more."],
      ["a stock with a decimal", { stock: "2.5" }, "Stock must be a whole number, 0 or more."],
    ])("refused: %s", async (_l, over, message) => {
      const res = await add(s1, { name: "Num", ...over });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(message);
      expect(await Product.countDocuments({})).toBe(0);
    });

    it("no price at all is refused", async () => {
      const res = await add(s1, { name: "No price", price: undefined });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Price must be more than ₹0.");
    });

    it("fine: sale price equal to price, sale price 0 / empty, stock 0", async () => {
      expect((await add(s1, { name: "A1", price: "100", salePrice: "100" })).status).toBe(201);
      expect((await add(s1, { name: "A2", salePrice: "0" })).status).toBe(201);
      expect((await add(s1, { name: "A3", salePrice: "" })).status).toBe(201);
      expect((await add(s1, { name: "A4", stock: "0" })).status).toBe(201);
    });

    it("numbers are saved as numbers", async () => {
      const p = await created(s1, { name: "Typed", price: "99.5", salePrice: "80", stock: "12" });
      const saved = await row(p._id);
      expect([saved.price, saved.salePrice, saved.stock]).toEqual([99.5, 80, 12]);
    });

    it("flat variants are checked one by one, with the variant's name in the message", async () => {
      const v = (over) => JSON.stringify([{ name: "S", price: 10, stock: 1, sku: "V-S" }, { name: "L", price: 20, stock: 2, sku: "V-L", ...over }]);
      const a = await add(s1, { name: "V1", variants: v({ price: -5 }) });
      expect(a.body.message).toBe("L: Price must be more than ₹0.");
      const b = await add(s1, { name: "V2", variants: v({ stock: -3 }) });
      expect(b.body.message).toBe("L: Stock must be a whole number, 0 or more.");
      const c = await add(s1, { name: "V3", variants: v({ salePrice: 99 }) });
      expect(c.body.message).toBe("L: Sale price cannot be more than the price (₹20).");
      expect((await add(s1, { name: "V4", variants: v({}) })).status).toBe(201);
    });

    it("a Size / Color product still works (price and stock come from the combinations)", async () => {
      const options = JSON.stringify([{ name: "Size", values: ["S", "L"] }]);
      const variants = JSON.stringify([{ options: { Size: "S" }, price: 100, stock: 3 }, { options: { Size: "L" }, price: 150, stock: 4 }]);
      const p = await created(s1, { name: "Shirt", price: undefined, stock: undefined, variantOptions: options, variants });
      const saved = await row(p._id);
      expect([saved.price, saved.stock, saved.variants.length]).toEqual([100, 7, 2]);
      const bad = await add(s1, { name: "Shirt 2", price: undefined, stock: undefined, variantOptions: options, variants: JSON.stringify([{ options: { Size: "S" }, price: 0, stock: 3 }, { options: { Size: "L" }, price: 150, stock: 4 }]) });
      expect(bad.status).toBe(400);
    });

    it("edit: the same numbers are checked, and only what is sent", async () => {
      const p = await created(s1, { name: "Edit num", price: "100" });
      expect((await edit(s1, p._id, { price: "0" })).body.message).toBe("Price must be more than ₹0.");
      expect((await edit(s1, p._id, { stock: "-1" })).body.message).toBe("Stock must be a whole number, 0 or more.");
      expect((await edit(s1, p._id, { salePrice: "500" })).body.message).toBe("Sale price cannot be more than the price (₹100).");
      expect((await edit(s1, p._id, { price: "200", salePrice: "150" })).status).toBe(200);
      expect((await edit(s1, p._id, { salePrice: "300" })).body.message).toBe("Sale price cannot be more than the price (₹200).");
      expect((await edit(s1, p._id, { status: "inactive" })).status).toBe(200); // nothing about numbers sent: fine
      const saved = await row(p._id);
      expect([saved.price, saved.salePrice, saved.status]).toEqual([200, 150, "inactive"]);
    });
  });

  /* ------------------------------------------------------------------------------ 4. slug and SKU */
  describe("slug and SKU", () => {
    it("two different products whose names start the same both save (Maggi Noodles / Maggi Masala)", async () => {
      const a = await created(s1, { name: "Maggi Noodles", sku: "maggi-001" }); // the form fills the automatic SKU itself
      const b = await created(s1, { name: "Maggi Masala", sku: "maggi-001" });
      const c = await created(s1, { name: "Maggi Atta", sku: "" });
      expect([(await row(a._id)).sku, (await row(b._id)).sku, (await row(c._id)).sku]).toEqual(["maggi-001", "maggi-002", "maggi-003"]);
    });

    it("the same product name from two sellers: both save, the page address gets a number", async () => {
      const a = await created(s1, { name: "Amul Butter 500g" });
      const b = await created(s2, { name: "Amul Butter 500g" });
      const c = await created(s2, { name: "Amul Butter 500g", sku: "own-1" });
      expect([(await row(a._id)).slug, (await row(b._id)).slug, (await row(c._id)).slug]).toEqual(["amul-butter-500g", "amul-butter-500g-2", "amul-butter-500g-3"]);
    });

    it("two sellers can use the same SKU code; one seller cannot use it twice", async () => {
      expect((await add(s1, { name: "Shirt A", sku: "SH-M-RED" })).status).toBe(201);
      expect((await add(s2, { name: "Shirt B", sku: "SH-M-RED" })).status).toBe(201);
      const again = await add(s1, { name: "Shirt C", sku: "SH-M-RED" });
      expect(again.status).toBe(400);
      expect(again.body.message).toBe('You already have a product with the SKU "SH-M-RED". Please use a different SKU.');
      expect(await Product.countDocuments({ sku: "SH-M-RED" })).toBe(2);
    });

    it("many products saved at the same second all get their own SKU and address", async () => {
      const results = await Promise.all(Array.from({ length: 6 }, () => add(s1, { name: "Parallel Product", sku: "" })));
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201, 201]);
      const rows = await Product.find({ name: "Parallel Product" }).lean();
      expect(new Set(rows.map((r) => r.sku)).size).toBe(6);
      expect(new Set(rows.map((r) => r.slug)).size).toBe(6);
    });

    it("the index is per seller: the old shop-wide SKU index is removed by the start-up step", async () => {
      const col = mongoose.connection.collection("products");
      await col.dropIndex("uniq_seller_sku").catch(() => {});
      await col.createIndex({ sku: 1 }, { unique: true, name: "sku_1" }); // how the old database looks
      await Product.deleteMany({});
      const doc = (seller, sku, slug) => ({ name: slug, slug, sku, sellerId: seller._id, headerId: grocery._id, categoryId: dairy._id, price: 1, stock: 1 });
      await col.insertOne(doc(s1, "SAME", "a-1"));
      await expect(col.insertOne(doc(s2, "SAME", "a-2"))).rejects.toThrow(/duplicate key/);
      const dropped = await dropLegacyIndexes();
      expect(dropped).toEqual(["products.sku_1"]);
      await Product.syncIndexes();
      await col.insertOne(doc(s2, "SAME", "a-2")); // now another seller may use it
      await expect(col.insertOne(doc(s2, "SAME", "a-3"))).rejects.toThrow(/duplicate key/); // but not twice for one seller
      expect(await dropLegacyIndexes()).toEqual([]); // nothing left to drop, safe to run again
    });

    it("edit: SKU rules", async () => {
      const a = await created(s1, { name: "Edit A", sku: "EA-1" });
      const b = await created(s1, { name: "Edit B", sku: "EB-1" });
      const other = await created(s2, { name: "Edit C", sku: "EC-1" });
      expect((await edit(s1, b._id, { sku: "EA-1" })).body.message).toBe('You already have a product with the SKU "EA-1". Please use a different SKU.');
      expect((await edit(s1, b._id, { sku: "EB-1", price: "90" })).status).toBe(200); // unchanged
      expect((await edit(s1, b._id, { sku: "EC-1" })).status).toBe(200); // another seller's code is fine
      expect((await edit(s1, b._id, { sku: "" })).status).toBe(200); // empty keeps the saved one
      expect((await row(b._id)).sku).toBe("EC-1");
      void a; void other;
    });

    it("edit: the page address stays, and a clash gets a number", async () => {
      const a = await created(s1, { name: "Slug A" });
      const b = await created(s1, { name: "Slug B" });
      expect((await edit(s1, b._id, { name: "Slug B", slug: "slug-b" })).status).toBe(200);
      expect((await row(b._id)).slug).toBe("slug-b");
      expect((await edit(s1, b._id, { name: "Slug B", slug: "slug-a" })).status).toBe(200);
      expect((await row(b._id)).slug).toBe("slug-a-2");
      expect((await row(a._id)).slug).toBe("slug-a");
    });
  });

  /* ------------------------------------------------------------------------------ 5. photo */
  describe("photo: no photo means draft, a public product needs at least one photo", () => {
    it("no photo: saved as a draft with a clear message, hidden from customers", async () => {
      const res = await add(s1, { name: "No photo", mainImage: undefined });
      expect(res.status).toBe(201);
      expect(res.body.message).toBe("Saved as a draft because it has no photo. Photo is mandatory to make a product public: add at least one photo, then set the status to Active.");
      const saved = await row(res.body.result._id);
      expect(saved.status).toBe("inactive");
      expect(saved.draftReasons).toEqual(["photo"]);
    });

    it.each([
      ["a main photo", { mainImage: PHOTO }],
      ["only a gallery photo", { mainImage: undefined, galleryImages: JSON.stringify([PHOTO]) }],
    ])("with %s: public as asked", async (_l, over) => {
      const res = await add(s1, { name: `Photo ${_l}`, ...over });
      expect(res.body.message).toBe("Product created successfully");
      const saved = await row(res.body.result._id);
      expect(saved.status).toBe("active");
      expect(saved.draftReasons).toEqual([]);
    });

    it("a photo on a variant is enough", async () => {
      const variants = JSON.stringify([{ name: "S", price: 10, stock: 1, sku: "VP-S", images: [PHOTO] }, { name: "L", price: 20, stock: 2, sku: "VP-L" }]);
      const res = await add(s1, { name: "Variant photo", mainImage: undefined, variants });
      expect(res.status).toBe(201);
      const saved = await row(res.body.result._id);
      expect(saved.status).toBe("active");
      expect(saved.draftReasons).toEqual([]);
    });

    it("an uploaded photo file is enough (main, gallery or variant)", async () => {
      const main = await add(s1, { name: "Uploaded main", mainImage: undefined }, [["mainImage", Buffer.from("x")]]);
      expect((await row(main.body.result._id)).status).toBe("active");
      const gal = await add(s1, { name: "Uploaded gallery", mainImage: undefined }, [["galleryImages", Buffer.from("x")]]);
      expect((await row(gal.body.result._id)).status).toBe("active");
      const variants = JSON.stringify([{ name: "S", price: 10, stock: 1, sku: "UV-S" }]);
      const ven = await add(s1, { name: "Uploaded variant", mainImage: undefined, variants }, [["variantImage_0_0", Buffer.from("x")]]);
      expect((await row(ven.body.result._id)).status).toBe("active");
    });

    it("a photo that could not be uploaded: draft, and the message says so", async () => {
      media.fail = true;
      const res = await add(s1, { name: "Upload broke", mainImage: undefined }, [["mainImage", Buffer.from("x")]]);
      expect(res.status).toBe(201);
      expect(res.body.message).toMatch(/photo could not be uploaded/);
      expect((await row(res.body.result._id)).status).toBe("inactive");
    });

    it("a draft someone saved as Draft on purpose, with a photo, stays a draft (not forced public)", async () => {
      const p = await created(s1, { name: "Wanted draft", status: "inactive" });
      const saved = await row(p._id);
      expect([saved.status, saved.draftReasons]).toEqual(["inactive", []]);
    });

    it("edit: making a photo-less draft public is refused with 'Photo is mandatory'", async () => {
      const made = await created(s1, { name: "Draft edit", mainImage: undefined });
      const res = await edit(s1, made._id, { name: "Draft edit", status: "active" });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Photo is mandatory. Please add at least one photo (main photo, gallery photo or a variant photo) before making this product public.");
      expect((await row(made._id)).status).toBe("inactive");
    });

    it("edit: after a photo is added (main, gallery or variant) it can be made public", async () => {
      for (const [label, fields, files] of [
        ["main URL", { mainImage: PHOTO }, []],
        ["main upload", {}, [["mainImage", Buffer.from("x")]]],
        ["gallery upload", {}, [["galleryImages", Buffer.from("x")]]],
        ["variant photo", { variants: JSON.stringify([{ name: "S", price: 10, stock: 1, sku: "ED-S", images: [PHOTO] }]) }, []],
      ]) {
        const made = await created(s1, { name: `Photo later ${label}`, mainImage: undefined, sku: `PL-${label.replace(/\W/g, "")}` });
        const res = await edit(s1, made._id, { name: `Photo later ${label}`, status: "active", ...fields }, files);
        expect([label, res.status]).toEqual([label, 200]);
        const saved = await row(made._id);
        expect([label, saved.status, saved.draftReasons]).toEqual([label, "active", []]);
      }
    });

    it("edit: adding the photo but leaving the status as Draft keeps it a draft (the seller publishes when he wants)", async () => {
      const made = await created(s1, { name: "Photo then draft", mainImage: undefined });
      expect((await edit(s1, made._id, { mainImage: PHOTO, status: "inactive" })).status).toBe(200);
      const saved = await row(made._id);
      expect([saved.status, saved.draftReasons]).toEqual(["inactive", []]);
      expect((await edit(s1, made._id, { status: "active" })).status).toBe(200);
      expect((await row(made._id)).status).toBe("active");
    });

    it("edit: a normal product with a photo is untouched by the rule; a live product that never had a photo can still be edited", async () => {
      const ok = await created(s1, { name: "Has photo" });
      expect((await edit(s1, ok._id, { price: "130", name: "Has photo" })).status).toBe(200);
      const legacy = await Product.collection.insertOne({ name: "Legacy no photo", slug: "legacy-no-photo", sku: "LEG-1", sellerId: s1._id, headerId: grocery._id, categoryId: dairy._id, price: 10, stock: 5, status: "active", approvalStatus: "approved", isDeleted: false, draftReasons: [], weight: "500 g", length: 10, breadth: 10, height: 10 });
      const res = await edit(s1, String(legacy.insertedId), { price: "12" });
      expect(res.status).toBe(200);
      expect((await row(String(legacy.insertedId))).price).toBe(12);
      // but switching a photo-less DRAFT to public is the thing that is refused
      await Product.updateOne({ _id: legacy.insertedId }, { $set: { status: "inactive" } });
      const pub = await edit(s1, String(legacy.insertedId), { status: "active" });
      expect(pub.status).toBe(400);
      expect(pub.body.message).toMatch(/^Photo is mandatory/);
    });

    it("a bulk-upload draft that still needs a parcel size keeps its own message", async () => {
      const made = await Product.collection.insertOne({ name: "Bulk draft", slug: "bulk-draft", sku: "BD-1", sellerId: s1._id, headerId: grocery._id, categoryId: dairy._id, price: 10, stock: 5, status: "inactive", approvalStatus: "approved", isDeleted: false, mainImage: PHOTO, draftReasons: ["parcel"] });
      const res = await edit(s1, String(made.insertedId), { status: "active" });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Parcel weight and box size are mandatory before this product can be made public.");
    });
  });

  /* ------------------------------------------------------------------------------ 5b. parcel weight and box size */
  describe("parcel weight and box size (what the courier needs)", () => {
    const noParcel = { weight: undefined, length: undefined, breadth: undefined, height: undefined };

    it("a product with a photo but NO parcel size is saved as a draft, with a clear message", async () => {
      const res = await add(s1, { name: "No parcel", ...noParcel });
      expect(res.status).toBe(201);
      expect(res.body.message).toBe("Saved as a draft because the parcel weight and box size are missing. They are mandatory to make a product public (the courier needs them): fill them, then set the status to Active.");
      const saved = await row(res.body.result._id);
      expect([saved.status, saved.draftReasons]).toEqual(["inactive", ["parcel"]]);
    });

    it("no photo AND no parcel size: one draft, both reasons, one message", async () => {
      const res = await add(s1, { name: "Nothing", mainImage: undefined, ...noParcel });
      expect(res.body.message).toBe("Saved as a draft because it has no photo and no parcel weight / box size. Both are mandatory to make a product public: add them, then set the status to Active.");
      expect((await row(res.body.result._id)).draftReasons).toEqual(["photo", "parcel"]);
    });

    it.each([
      ["weight only", { length: undefined, breadth: undefined, height: undefined }],
      ["one side missing", { height: "" }],
      ["box only, no weight", { weight: "" }],
    ])("an incomplete parcel (%s) waits as a draft", async (label, over) => {
      const res = await add(s1, { name: "Half " + label, ...over });
      expect(res.status).toBe(201);
      expect((await row(res.body.result._id)).draftReasons).toEqual(["parcel"]);
    });

    it.each([
      ["a weight that is not a weight", { weight: "abc" }, "Weight must be written like 500 g or 1.5 kg."],
      ["a weight without a unit", { weight: "500" }, "Weight must be written like 500 g or 1.5 kg."],
      ["a weight of 0", { weight: "0 g" }, "Weight must be more than 0."],
      ["a weight above 100 kg (500 kg typed instead of 500 g)", { weight: "500 kg" }, "Weight looks wrong (more than 100 kg). Please check the unit (g or kg)."],
      ["a negative side", { length: "-5" }, "Length must be more than 0 cm."],
      ["a side that is not a number", { height: "abc" }, "Height must be more than 0 cm."],
      ["a side above 200 cm", { breadth: "300" }, "Width looks wrong (more than 200 cm). Please check it."],
    ])("refused: %s", async (_label, over, message) => {
      const res = await add(s1, { name: "Bad parcel", ...over });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(message);
      expect(await Product.countDocuments({})).toBe(0);
    });

    it("good parcels are public at once: grams, kilos, decimals, the biggest allowed", async () => {
      const cases = [
        { weight: "250 g" },
        { weight: "1.5 kg" },
        { weight: "100 kg", length: "200", breadth: "200", height: "200" },
        { length: "30.5", breadth: "20.3", height: "2.5" },
      ];
      for (let i = 0; i < cases.length; i += 1) {
        const res = await add(s1, { name: "Good parcel " + i, ...cases[i] });
        expect([i, res.status, res.body.message]).toEqual([i, 201, "Product created successfully"]);
        expect((await row(res.body.result._id)).status).toBe("active");
      }
      const p = await Product.findOne({ name: "Good parcel 3" }).lean();
      expect([p.length, p.breadth, p.height]).toEqual([30.5, 20.3, 2.5]);
    });

    it("edit: a draft that waits for the parcel size cannot go public until it is filled", async () => {
      const made = await created(s1, { name: "Parcel later", ...noParcel });
      const blocked = await edit(s1, made._id, { status: "active" });
      expect(blocked.status).toBe(400);
      expect(blocked.body.message).toBe("Parcel weight and box size are mandatory before this product can be made public.");
      const half = await edit(s1, made._id, { status: "active", weight: "500 g" });
      expect(half.status).toBe(400);
      const ok = await edit(s1, made._id, { status: "active", weight: "500 g", length: "20", breadth: "15", height: "8" });
      expect(ok.status).toBe(200);
      const saved = await row(made._id);
      expect([saved.status, saved.draftReasons, saved.weight, saved.length]).toEqual(["active", [], "500 g", 20]);
    });

    it("edit: a live product cannot lose its parcel size while it stays public; as a draft it can", async () => {
      const p = await created(s1, { name: "Keep parcel" });
      const cleared = await edit(s1, p._id, { weight: "" });
      expect(cleared.status).toBe(400);
      expect(cleared.body.message).toBe("Parcel weight and box size are mandatory before this product can be made public.");
      expect((await row(p._id)).weight).toBe("500 g");
      expect((await edit(s1, p._id, { weight: "750 g", length: "12", breadth: "12", height: "12" })).status).toBe(200);
      expect((await edit(s1, p._id, { status: "inactive", weight: "" })).status).toBe(200); // a draft may be incomplete
    });

    it("edit: nonsense is refused, and only the parcel fields that are sent are looked at", async () => {
      const p = await created(s1, { name: "Edit parcel" });
      expect((await edit(s1, p._id, { weight: "heavy" })).status).toBe(400);
      expect((await edit(s1, p._id, { height: "999" })).status).toBe(400);
      expect((await edit(s1, p._id, { price: "150" })).status).toBe(200); // no parcel field sent: nothing to say
      expect((await row(p._id)).price).toBe(150);
    });

    it("an old live product that never had a parcel size can still be edited (it is not forced to draft)", async () => {
      const old = await Product.collection.insertOne({ name: "Old no parcel", slug: "old-no-parcel", sku: "OLD-1", sellerId: s1._id, headerId: grocery._id, categoryId: dairy._id, price: 10, stock: 5, status: "active", approvalStatus: "approved", isDeleted: false, draftReasons: [], mainImage: PHOTO });
      const res = await edit(s1, String(old.insertedId), { price: "12" });
      expect(res.status).toBe(200);
      expect((await row(String(old.insertedId))).status).toBe("active");
    });

    it("a Size / Color product has the same parcel rule", async () => {
      const options = JSON.stringify([{ name: "Size", values: ["S", "L"] }]);
      const variants = JSON.stringify([{ options: { Size: "S" }, price: 100, stock: 3 }, { options: { Size: "L" }, price: 150, stock: 4 }]);
      const res = await add(s1, { name: "Shirt parcel", price: undefined, stock: undefined, variantOptions: options, variants, ...noParcel });
      expect(res.status).toBe(201);
      expect((await row(res.body.result._id)).draftReasons).toEqual(["parcel"]);
    });
  });

  /* ------------------------------------------------------------------------------ 6. category on edit */
  describe("edit: category", () => {
    it("moving to another real category of the same header works; a wrong one is refused", async () => {
      const dairy2 = await Category.create({ name: "Bakery", slug: "bakery", type: "category", parentId: grocery._id });
      const p = await created(s1, { name: "Move me" });
      const ok = await edit(s1, p._id, { headerId: String(grocery._id), categoryId: String(dairy2._id), subcategoryId: "" });
      expect(ok.status).toBe(200);
      expect(String((await row(p._id)).categoryId)).toBe(String(dairy2._id));
      const wrong = await edit(s1, p._id, { headerId: String(mobile._id), categoryId: String(dairy2._id) });
      expect(wrong.status).toBe(400);
      expect(wrong.body.message).toMatch(/does not belong to the selected header/);
      const fake = await edit(s1, p._id, { headerId: String(new mongoose.Types.ObjectId()), categoryId: String(new mongoose.Types.ObjectId()) });
      expect(fake.status).toBe(400);
      expect(String((await row(p._id)).headerId)).toBe(String(grocery._id));
    });

    it("an edit that keeps the same categories works even after the category was switched off", async () => {
      const p = await created(s1, { name: "Old cat", subcategoryId: String(milk._id) });
      await Category.updateOne({ _id: dairy._id }, { $set: { status: "inactive" } });
      const res = await edit(s1, p._id, { headerId: String(grocery._id), categoryId: String(dairy._id), subcategoryId: String(milk._id), price: "150" });
      expect(res.status).toBe(200);
      expect((await row(p._id)).price).toBe(150);
    });
  });

  /* ------------------------------------------------------------------------------ 7. the rest keeps working */
  describe("the usual flows", () => {
    it("a full normal product: add, edit, price change, name change, deactivate and activate again", async () => {
      const p = await created(s1, { name: "Full Flow", description: "good", brand: "B", tags: "a,b" });
      let saved = await row(p._id);
      expect([saved.status, saved.approvalStatus, saved.draftReasons.length, saved.sku, saved.slug]).toEqual(["active", "approved", 0, "fullf-001", "full-flow"]);
      expect((await edit(s1, p._id, { name: "Full Flow 2", slug: "full-flow", price: "250", salePrice: "200", stock: "9" })).status).toBe(200);
      expect((await edit(s1, p._id, { status: "inactive" })).status).toBe(200);
      expect((await edit(s1, p._id, { status: "active" })).status).toBe(200);
      saved = await row(p._id);
      expect([saved.name, saved.price, saved.salePrice, saved.stock, saved.status, saved.slug]).toEqual(["Full Flow 2", 250, 200, 9, "active", "full-flow"]);
    });

    it("another seller cannot edit it; the admin cannot edit or delete it either", async () => {
      const p = await created(s1, { name: "Mine" });
      expect((await edit(s2, p._id, { price: "5" })).status).toBe(404);
      const e = await edit("admin", p._id, { price: "55" });
      expect(e.status).toBe(403);
      expect(e.body.message).toMatch(/Hide \/ Show/);
      expect((await row(p._id)).price).toBe(100);
      expect((await request(app).delete(`/api/products/${p._id}`).set("Authorization", adminTok)).status).toBe(403);
      expect((await request(app).post("/api/products/bulk-delete").set("Authorization", adminTok).send({ productIds: [String(p._id)] })).status).toBe(403);
      expect(await row(p._id)).toBeTruthy();
    });

    it("the admin hides a product (customers lose it, seller can not turn it on) and shows it again", async () => {
      const p = await created(s1, { name: "Hide me" });
      const vis = (who, id, hidden) => request(app).patch(`/api/products/${id}/visibility`).set("Authorization", who === "admin" ? adminTok : tok(who._id)).send({ hidden });
      expect((await vis(s1, p._id, true)).status).toBe(403); // a seller can not use it
      const hide = await vis("admin", p._id, true);
      expect(hide.status).toBe(200);
      let saved = await row(p._id);
      expect([saved.status, saved.hiddenByAdmin]).toEqual(["inactive", true]);
      // customers: not in the list, not on the product page (inactive)
      const list = await request(app).get("/api/products");
      expect(JSON.stringify(list.body)).not.toContain("Hide me");
      // the seller cannot switch it back on, but can still edit other things
      const on = await edit(s1, p._id, { status: "active" });
      expect(on.status).toBe(403);
      expect(on.body.message).toMatch(/admin has hidden/i);
      expect((await edit(s1, p._id, { name: "Hide me", price: "120" })).status).toBe(200);
      expect((await row(p._id)).hiddenByAdmin).toBe(true);
      // a seller cannot send hiddenByAdmin=false by hand
      await edit(s1, p._id, { hiddenByAdmin: "false" });
      expect((await row(p._id)).hiddenByAdmin).toBe(true);
      // show again
      expect((await vis("admin", p._id, false)).status).toBe(200);
      saved = await row(p._id);
      expect([saved.status, saved.hiddenByAdmin]).toEqual(["active", false]);
      // showing a product that is not hidden is refused
      expect((await vis("admin", p._id, false)).status).toBe(400);
    });

    it("a hidden product that has no photo stays off sale after Show", async () => {
      const p = await created(s1, { name: "No photo later" });
      await request(app).patch(`/api/products/${p._id}/visibility`).set("Authorization", adminTok).send({ hidden: true });
      await Product.updateOne({ _id: p._id }, { $set: { mainImage: "", galleryImages: [], variants: [] } });
      const res = await request(app).patch(`/api/products/${p._id}/visibility`).set("Authorization", adminTok).send({ hidden: false });
      expect(res.status).toBe(200);
      const saved = await row(p._id);
      expect([saved.status, saved.hiddenByAdmin]).toEqual(["inactive", false]);
    });

    it("the product always belongs to the logged-in seller, whatever the form says", async () => {
      const p = await created(s1, { name: "Owner", sellerId: String(s2._id) });
      expect(String((await row(p._id)).sellerId)).toBe(String(s1._id));
    });

    it("a seller who is not approved cannot add", async () => {
      await Seller.updateOne({ _id: s1._id }, { $set: { isActive: false, isVerified: false, applicationStatus: "pending" } });
      const res = await add(s1, { name: "Blocked" });
      expect([401, 403]).toContain(res.status);
    });
  });
});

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
import Brand from "../app/models/brand.js";
import { decideAdminAccess } from "../app/config/adminAccess.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "brand-mobile-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

// Pictures are not sent to Cloudinary in the test: the mock answers with a link.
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

/* --------------------------------------------------------------------------- rules table (no database) */
describe("admin access rules for the Brand Master", () => {
  const staff = (permissions, accessType = "write") => ({ isSuper: false, permissions, accessType });
  it("a staff admin needs the Brands module (or Products / Categories to only read it)", () => {
    expect(decideAdminAccess(staff(["brands"]), "POST", "/api/admin/brands").allowed).toBe(true);
    expect(decideAdminAccess(staff(["brands"]), "PUT", "/api/admin/brands/abc").allowed).toBe(true);
    expect(decideAdminAccess(staff(["brands"]), "DELETE", "/api/admin/brands/abc").allowed).toBe(true);
    expect(decideAdminAccess(staff(["orders"]), "POST", "/api/admin/brands").allowed).toBe(false);
    expect(decideAdminAccess(staff(["orders"]), "GET", "/api/admin/brands").allowed).toBe(false);
    expect(decideAdminAccess(staff(["products"]), "GET", "/api/admin/brands").allowed).toBe(true);
    expect(decideAdminAccess(staff(["products"]), "POST", "/api/admin/brands").allowed).toBe(false);
    expect(decideAdminAccess(staff(["brands"], "read"), "POST", "/api/admin/brands").allowed).toBe(false);
    expect(decideAdminAccess(staff(["brands"], "read"), "GET", "/api/admin/brands").allowed).toBe(true);
  });
  it("the public brand list is open to every admin, the main admin can do all", () => {
    expect(decideAdminAccess(staff([]), "GET", "/api/brands?headerId=1").allowed).toBe(true);
    expect(decideAdminAccess({ isSuper: true, permissions: [], accessType: "write" }, "DELETE", "/api/admin/brands/x").allowed).toBe(true);
  });
});

// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

const PHOTO = "https://img.test/photo.jpg";
const PNG = { filename: "logo.png", contentType: "image/png" };

(RUN ? describe : describe.skip)("Brand master, mobile form and brand store - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  let seller, other, mobileHdr, groceryHdr, phones, dairy, phonesSub;
  let n = 0;
  const tok = (id, role = "seller") => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const adminTok = tok(new mongoose.Types.ObjectId(), "admin");

  const mkSeller = (name) => {
    n += 1;
    return Seller.create({ name, email: `b${Date.now()}${n}@x.com`, phone: `97${String(Date.now()).slice(-6)}${n}0`.slice(0, 10), password: "Password@123", shopName: name, pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.8, 22.7] } });
  };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `brand_mobile_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    seller = await mkSeller("Mobile Seller");
    other = await mkSeller("Other Seller");
    mobileHdr = await Category.create({ name: "Mobiles", slug: "mobiles", type: "header", adminCommissionValue: 2, productFormType: "mobile" });
    groceryHdr = await Category.create({ name: "Grocery", slug: "grocery", type: "header", adminCommissionValue: 10 });
    phones = await Category.create({ name: "Smartphones", slug: "smartphones", type: "category", parentId: mobileHdr._id });
    phonesSub = await Category.create({ name: "5G Phones", slug: "5g-phones", type: "subcategory", parentId: phones._id });
    dairy = await Category.create({ name: "Dairy", slug: "dairy", type: "category", parentId: groceryHdr._id });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  /* ---------------------------------------------------------------------------------- helpers */
  const brandBody = (over = {}) => ({ name: "Motorola", headerIds: JSON.stringify([String(mobileHdr._id)]), logo: "https://img.test/moto.png", ...over });
  const postBrand = (over = {}, files = []) => {
    const r = request(app).post("/api/admin/brands").set("Authorization", adminTok);
    for (const [k, v] of Object.entries(brandBody(over))) if (v !== undefined) r.field(k, v);
    for (const [k, buf] of files) r.attach(k, buf, PNG);
    return r;
  };
  const putBrand = (id, fields, files = []) => {
    const r = request(app).put(`/api/admin/brands/${id}`).set("Authorization", adminTok);
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) r.field(k, v);
    for (const [k, buf] of files) r.attach(k, buf, PNG);
    return r;
  };
  const mkBrand = async (over = {}) => {
    const res = await postBrand(over);
    expect(res.status).toBe(201);
    return res.body.result;
  };

  const AXES = [{ name: "RAM", values: ["4GB", "8GB"] }, { name: "Storage", values: ["64GB", "128GB"] }, { name: "Color", values: ["Blue", "Black"], hasImages: true }];
  const VARIANTS = [
    { options: { RAM: "4GB", Storage: "64GB", Color: "Blue" }, price: 12999, salePrice: 10999, stock: 5 },
    { options: { RAM: "4GB", Storage: "128GB", Color: "Black" }, price: 13999, salePrice: 11499, stock: 2 },
    { options: { RAM: "8GB", Storage: "128GB", Color: "Blue" }, price: 15999, salePrice: 12499, stock: 5 },
  ];
  const SPECS = [{ key: "Display", value: '6.7" FHD+' }, { key: "Camera", value: "50MP" }, { key: "Battery", value: "5000 mAh" }, { key: "Warranty", value: "1 Year" }];
  const mobileFields = (brand, over = {}) => ({
    name: "Motorola G710 Power 5G", headerId: String(mobileHdr._id), categoryId: String(phones._id),
    brandId: brand ? String(brand._id) : "", conditionType: "new",
    variantOptions: JSON.stringify(AXES), variants: JSON.stringify(VARIANTS), specifications: JSON.stringify(SPECS),
    mainImage: PHOTO, weight: "500 g", length: "20", breadth: "10", height: "8", ...over,
  });
  const post = (who, fields) => {
    const r = request(app).post("/api/products").set("Authorization", tok((who || seller)._id));
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) r.field(k, v);
    return r;
  };
  const put = (who, id, fields) => {
    const r = request(app).put(`/api/products/${id}`).set("Authorization", tok((who || seller)._id));
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) r.field(k, v);
    return r;
  };
  const createMobile = async (brand, over) => {
    const res = await post(seller, mobileFields(brand, over));
    expect(res.status).toBe(201);
    return res.body.result;
  };
  const row = (id) => Product.findById(id).lean();

  /* ---------------------------------------------------------------------------------- 1. Brand Master */
  describe("1. admin creates the Brand Master", () => {
    it("a brand with name, logo, store name, store URL, banner and description, for a header", async () => {
      const res = await postBrand({ name: "Samsung", storeName: "Samsung Official Store", slug: "samsung-store", description: "Galaxy phones", banner: "https://img.test/b.jpg" });
      expect(res.status).toBe(201);
      const b = await Brand.findById(res.body.result._id).lean();
      expect(b).toMatchObject({ name: "Samsung", storeName: "Samsung Official Store", slug: "samsung-store", description: "Galaxy phones", banner: "https://img.test/b.jpg", status: "active" });
      expect(b.headerIds.map(String)).toEqual([String(mobileHdr._id)]);
    });

    it("logo and banner can be uploaded as pictures", async () => {
      const res = await postBrand({ logo: undefined }, [["logo", Buffer.from("png")], ["banner", Buffer.from("png")]]);
      expect(res.status).toBe(201);
      expect(res.body.result.logo).toMatch(/^https:\/\/cdn\.test\/brands\//);
      expect(res.body.result.banner).toMatch(/^https:\/\/cdn\.test\/brands\/banners\//);
    });

    it("the store name and the store URL are made from the brand name when left empty", async () => {
      const b = await mkBrand({ name: "OnePlus" });
      expect(b.storeName).toBe("OnePlus Store");
      expect(b.slug).toBe("oneplus-store");
    });

    it("one brand can be for several headers", async () => {
      const b = await mkBrand({ name: "LG", headerIds: JSON.stringify([String(mobileHdr._id), String(groceryHdr._id)]) });
      expect(b.headerIds).toHaveLength(2);
    });

    it.each([
      ["no name", { name: "" }, /name is required/i],
      ["a very long name", { name: "x".repeat(61) }, /too long/i],
      ["no header", { headerIds: JSON.stringify([]) }, /at least one header/i],
      ["a header id that does not exist", { headerIds: JSON.stringify([String(new mongoose.Types.ObjectId())]) }, /not found/i],
      ["a bad header id", { headerIds: JSON.stringify(["abc"]) }, /not valid/i],
      ["no logo", { logo: "" }, /logo/i],
      ["a store URL with capital letters and spaces", { slug: "My Store!" }, /small letters, numbers and dashes/i],
    ])("%s is refused", async (_l, over, msg) => {
      const res = await postBrand(over);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(msg);
      expect(await Brand.countDocuments()).toBe(0);
    });

    it("a category or sub-category cannot be used as the header of a brand", async () => {
      const res = await postBrand({ headerIds: JSON.stringify([String(phones._id)]) });
      expect(res.status).toBe(400);
    });

    it("the same brand twice (even in other capital letters) and the same store URL twice are refused", async () => {
      await mkBrand({ name: "Motorola" });
      const again = await postBrand({ name: "  motorola " });
      expect(again.status).toBe(400);
      expect(again.body.message).toMatch(/already exists/i);
      const sameUrl = await postBrand({ name: "Moto Two", slug: "motorola-store" });
      expect(sameUrl.status).toBe(400);
      expect(sameUrl.body.message).toMatch(/store url is already used/i);
    });

    it("a picture that is not an image is refused", async () => {
      const res = await postBrand({ logo: undefined }, [["logo", Buffer.from("x")]]);
      expect(res.status).toBe(201); // png content type: fine
      const bad = await request(app).post("/api/admin/brands").set("Authorization", adminTok)
        .field("name", "Bad").field("headerIds", JSON.stringify([String(mobileHdr._id)]))
        .attach("logo", Buffer.from("x"), { filename: "a.pdf", contentType: "application/pdf" });
      expect(bad.status).toBe(400);
      expect(bad.body.message).toMatch(/picture/i);
    });

    it("only an admin can create, edit or delete a brand", async () => {
      const asSeller = await request(app).post("/api/admin/brands").set("Authorization", tok(seller._id)).field("name", "X");
      expect(asSeller.status).toBe(403);
      const none = await request(app).post("/api/admin/brands").field("name", "X");
      expect(none.status).toBe(401);
      const b = await mkBrand();
      expect((await request(app).put(`/api/admin/brands/${b._id}`).set("Authorization", tok(seller._id)).field("name", "Y")).status).toBe(403);
      expect((await request(app).delete(`/api/admin/brands/${b._id}`).set("Authorization", tok(seller._id))).status).toBe(403);
    });
  });

  describe("2. edit, switch off and delete a brand", () => {
    it("edit the name, the header list and the store URL", async () => {
      const b = await mkBrand();
      const res = await putBrand(b._id, { name: "Moto", slug: "moto-world", headerIds: JSON.stringify([String(mobileHdr._id), String(groceryHdr._id)]), description: "New text" });
      expect(res.status).toBe(200);
      const after = await Brand.findById(b._id).lean();
      expect(after).toMatchObject({ name: "Moto", slug: "moto-world", description: "New text" });
      expect(after.headerIds).toHaveLength(2);
    });

    it("renaming a brand updates the name copy on its products", async () => {
      const b = await mkBrand();
      const p = await createMobile(b);
      expect((await row(p._id)).brand).toBe("Motorola");
      await putBrand(b._id, { name: "Motorola India" });
      expect((await row(p._id)).brand).toBe("Motorola India");
    });

    it("a name or a store URL of another brand cannot be taken", async () => {
      await mkBrand({ name: "Samsung" });
      const b = await mkBrand({ name: "Motorola" });
      expect((await putBrand(b._id, { name: "samsung" })).status).toBe(400);
      expect((await putBrand(b._id, { slug: "samsung-store" })).status).toBe(400);
      expect((await putBrand(b._id, { name: "Motorola" })).status).toBe(200); // its own name is fine
    });

    it("the banner can be removed and the logo replaced", async () => {
      const b = await mkBrand({ banner: "https://img.test/b.jpg" });
      await putBrand(b._id, { banner: "" }, [["logo", Buffer.from("png")]]);
      const after = await Brand.findById(b._id).lean();
      expect(after.banner).toBe("");
      expect(after.logo).toMatch(/cdn\.test/);
    });

    it("a brand in use cannot be deleted (switch it off instead); an unused one can", async () => {
      const b = await mkBrand();
      await createMobile(b);
      const blocked = await request(app).delete(`/api/admin/brands/${b._id}`).set("Authorization", adminTok);
      expect(blocked.status).toBe(409);
      expect(blocked.body.message).toMatch(/1 product uses this brand/i);
      expect(await Brand.countDocuments()).toBe(1);
      const free = await mkBrand({ name: "Nokia" });
      expect((await request(app).delete(`/api/admin/brands/${free._id}`).set("Authorization", adminTok)).status).toBe(200);
      expect(await Brand.countDocuments()).toBe(1);
    });

    it("the admin list shows every brand with its product count", async () => {
      const b = await mkBrand();
      await createMobile(b);
      await mkBrand({ name: "Nokia", status: "inactive" });
      const res = await request(app).get("/api/admin/brands").set("Authorization", adminTok);
      expect(res.status).toBe(200);
      const byName = Object.fromEntries(res.body.results.map((x) => [x.name, x]));
      expect(byName.Motorola.productCount).toBe(1);
      expect(byName.Nokia.productCount).toBe(0);
      expect(byName.Nokia.status).toBe("inactive");
    });
  });

  describe("3. the seller sees only the brands the admin made for the chosen header", () => {
    it("brands of the header, active ones only, with logo and store name", async () => {
      await mkBrand({ name: "Motorola" });
      await mkBrand({ name: "Samsung" });
      await mkBrand({ name: "Nokia", status: "inactive" });
      await mkBrand({ name: "Amul", headerIds: JSON.stringify([String(groceryHdr._id)]) });
      const mob = await request(app).get(`/api/brands?headerId=${mobileHdr._id}`).set("Authorization", tok(seller._id));
      expect(mob.status).toBe(200);
      expect(mob.body.results.map((b) => b.name)).toEqual(["Motorola", "Samsung"]);
      expect(mob.body.results[0]).toMatchObject({ logo: "https://img.test/moto.png", storeName: "Motorola Store" });
      const gro = await request(app).get(`/api/brands?headerId=${groceryHdr._id}`);
      expect(gro.body.results.map((b) => b.name)).toEqual(["Amul"]);
      expect((await request(app).get("/api/brands?headerId=nope")).status).toBe(400);
    });
  });

  /* ---------------------------------------------------------------------------------- 4. header form type */
  describe("4. the header decides the form (mobile or normal)", () => {
    it("admin makes a header a Mobile header, and back", async () => {
      const res = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Phones Zone").field("slug", "phones-zone").field("type", "header").field("productFormType", "mobile");
      expect(res.status).toBe(201);
      const h = await Category.findOne({ slug: "phones-zone" }).lean();
      expect(h.productFormType).toBe("mobile");
      const back = await request(app).put(`/api/admin/categories/${h._id}`).set("Authorization", adminTok).field("productFormType", "standard");
      expect(back.status).toBe(200);
      expect((await Category.findById(h._id).lean()).productFormType).toBe("standard");
    });

    it("anything that is not 'mobile' is the normal form, and a category (not a header) is always normal", async () => {
      const res = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Odd").field("slug", "odd").field("type", "header").field("productFormType", "laptop");
      expect(res.status).toBe(201);
      expect((await Category.findOne({ slug: "odd" }).lean()).productFormType).toBe("standard");
      const cat = await request(app).post("/api/admin/categories").set("Authorization", adminTok)
        .field("name", "Sub").field("slug", "sub-x").field("type", "category").field("parentId", String(mobileHdr._id)).field("productFormType", "mobile");
      expect(cat.status).toBe(201);
      expect((await Category.findOne({ slug: "sub-x" }).lean()).productFormType).toBe("standard");
    });

    it("the category list carries the flag (the seller form reads it)", async () => {
      const res = await request(app).get("/api/categories?type=header");
      const m = res.body.results.find((c) => c.slug === "mobiles");
      expect(m.productFormType).toBe("mobile");
    });
  });

  /* ---------------------------------------------------------------------------------- 5. the mobile product */
  describe("5. adding a mobile", () => {
    it("a complete mobile: brand, RAM / Storage / Color with selling price and MRP, key details", async () => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(String(p.brandId)).toBe(String(brand._id));
      expect(p.brand).toBe("Motorola");
      expect(p.conditionType).toBe("new");
      expect(p.variantOptions.map((o) => o.name)).toEqual(["RAM", "Storage", "Color"]);
      expect(p.variants.map((v) => v.name)).toEqual(["4GB / 64GB / Blue", "4GB / 128GB / Black", "8GB / 128GB / Blue"]);
      expect(p.variants[0]).toMatchObject({ price: 12999, salePrice: 10999, stock: 5 });
      expect(p.status).toBe("active");
      expect(p.price).toBe(12999);
      expect(p.salePrice).toBe(10999);
      expect(p.stock).toBe(12);
    });

    it("the sub-category is optional", async () => {
      const brand = await mkBrand();
      const without = await post(seller, mobileFields(brand));
      expect(without.status).toBe(201);
      expect((await row(without.body.result._id)).subcategoryId).toBeNull();
      const withSub = await post(seller, mobileFields(brand, { name: "With sub", subcategoryId: String(phonesSub._id) }));
      expect(withSub.status).toBe(201);
      expect(String((await row(withSub.body.result._id)).subcategoryId)).toBe(String(phonesSub._id));
    });

    it("a mobile without a brand is refused", async () => {
      const res = await post(seller, mobileFields(null));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/choose the brand/i);
      expect(await Product.countDocuments()).toBe(0);
    });

    it("a brand typed as free text is not enough for a mobile", async () => {
      await mkBrand();
      const res = await post(seller, mobileFields(null, { brand: "Motorola" }));
      expect(res.status).toBe(400);
    });

    it("a brand of another header, a switched-off brand and a made-up brand are refused", async () => {
      const grocery = await mkBrand({ name: "Amul", headerIds: JSON.stringify([String(groceryHdr._id)]) });
      const off = await mkBrand({ name: "Nokia", status: "inactive" });
      const a = await post(seller, mobileFields(grocery));
      expect(a.status).toBe(400);
      expect(a.body.message).toMatch(/not available for this category/i);
      const b = await post(seller, mobileFields(off));
      expect(b.status).toBe(400);
      expect(b.body.message).toMatch(/switched off/i);
      const c = await post(seller, mobileFields({ _id: new mongoose.Types.ObjectId() }));
      expect(c.status).toBe(400);
      expect(c.body.message).toMatch(/not found/i);
      const d = await post(seller, mobileFields({ _id: "abc" }));
      expect(d.status).toBe(400);
      expect(await Product.countDocuments()).toBe(0);
    });

    it.each([
      ["RAM missing", { variantOptions: JSON.stringify(AXES.filter((a) => a.name !== "RAM")), variants: JSON.stringify(VARIANTS.map((v) => ({ ...v, options: { Storage: v.options.Storage, Color: v.options.Color } }))) }, /RAM, Storage and Color/i],
      ["Color missing", { variantOptions: JSON.stringify(AXES.filter((a) => a.name !== "Color")), variants: JSON.stringify(VARIANTS.map((v) => ({ ...v, options: { RAM: v.options.RAM, Storage: v.options.Storage } }))) }, /RAM, Storage and Color/i],
      ["old Size option instead", { variantOptions: JSON.stringify([{ name: "Size", values: ["M"] }]), variants: JSON.stringify([{ options: { Size: "M" }, price: 100, salePrice: 90, stock: 1 }]) }, /RAM, Storage and Color/i],
      ["selling price missing", { variants: JSON.stringify([{ ...VARIANTS[0], salePrice: "" }]) }, /selling price must be more/i],
      ["selling price above MRP", { variants: JSON.stringify([{ ...VARIANTS[0], salePrice: 20000 }]) }, /cannot be more than/i],
      ["MRP missing", { variants: JSON.stringify([{ ...VARIANTS[0], price: "" }]) }, /price/i],
      ["stock not a whole number", { variants: JSON.stringify([{ ...VARIANTS[0], stock: 2.5 }]) }, /stock/i],
      ["negative stock", { variants: JSON.stringify([{ ...VARIANTS[0], stock: -1 }]) }, /stock/i],
      ["no variants at all", { variants: JSON.stringify([]) }, /variant/i],
      ["Display missing", { specifications: JSON.stringify(SPECS.filter((s) => s.key !== "Display")) }, /Display/],
      ["Camera and Battery empty", { specifications: JSON.stringify([{ key: "Display", value: "6.7" }, { key: "Camera", value: " " }]) }, /Camera, Battery/],
      ["no key details", { specifications: undefined }, /Display, Camera, Battery/],
    ])("%s: refused with a plain message", async (_l, over, msg) => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, over));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(msg);
      expect(await Product.countDocuments()).toBe(0);
    });

    it("the same combination twice is refused", async () => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, { variants: JSON.stringify([VARIANTS[0], VARIANTS[0]]) }));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/added twice/i);
    });

    it("a mobile with no photo is saved as a draft (same rule as every product)", async () => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, { mainImage: undefined }));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(p.status).toBe("inactive");
      expect(p.draftReasons).toContain("photo");
    });

    it("the client cannot make it a Top Deal and cannot name another seller", async () => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, { isTopDeal: "true", sellerId: String(other._id) }));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(p.isTopDeal).toBe(false);
      expect(String(p.sellerId)).toBe(String(seller._id));
    });
  });

  describe("6. a refurbished mobile", () => {
    const refurb = (over = {}) => JSON.stringify({ grade: "Excellent (Grade A)", batteryHealth: 88, warrantyMonths: 6, imeiNumber: "356938035643809", ...over });
    it("condition, battery health, warranty and IMEI are saved", async () => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, { conditionType: "refurbished", refurbishedDetails: refurb() }));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(p.conditionType).toBe("refurbished");
      expect(p.refurbishedDetails).toMatchObject({ grade: "Excellent (Grade A)", batteryHealth: 88, warrantyMonths: 6, imeiNumber: "356938035643809" });
    });

    it("battery health and IMEI are optional, condition and warranty are not", async () => {
      const brand = await mkBrand();
      const ok = await post(seller, mobileFields(brand, { conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Good (Grade B)", warrantyMonths: 0 }) }));
      expect(ok.status).toBe(201);
      const noGrade = await post(seller, mobileFields(brand, { name: "A", conditionType: "refurbished", refurbishedDetails: JSON.stringify({ warrantyMonths: 3 }) }));
      expect(noGrade.status).toBe(400);
      expect(noGrade.body.message).toMatch(/condition/i);
      const noWarranty = await post(seller, mobileFields(brand, { name: "B", conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Fair (Grade C)" }) }));
      expect(noWarranty.status).toBe(400);
      expect(noWarranty.body.message).toMatch(/warranty/i);
      const noDetails = await post(seller, mobileFields(brand, { name: "C", conditionType: "refurbished" }));
      expect(noDetails.status).toBe(400);
    });

    it.each([
      ["a grade that is not in the list", { grade: "Mint" }, /condition/i],
      ["warranty of 61 months", { warrantyMonths: 61 }, /warranty/i],
      ["warranty with a fraction", { warrantyMonths: 1.5 }, /warranty/i],
      ["battery health 0", { batteryHealth: 0 }, /battery health/i],
      ["battery health 101", { batteryHealth: 101 }, /battery health/i],
      ["an IMEI of 10 digits", { imeiNumber: "1234567890" }, /IMEI/],
      ["an IMEI with letters", { imeiNumber: "35693803564380a" }, /IMEI/],
    ])("%s is refused", async (_l, over, msg) => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, { conditionType: "refurbished", refurbishedDetails: refurb(over) }));
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(msg);
    });

    it("a NEW mobile never keeps refurbished details, and an unknown condition becomes new", async () => {
      const brand = await mkBrand();
      const res = await post(seller, mobileFields(brand, { conditionType: "banana", refurbishedDetails: refurb() }));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(p.conditionType).toBe("new");
      expect(p.refurbishedDetails?.grade).toBeUndefined();
    });
  });

  /* ---------------------------------------------------------------------------------- 7. other headers stay normal */
  describe("7. every other header keeps the normal form", () => {
    const grocery = (over = {}) => ({ name: "Amul Butter", price: "50", stock: "10", headerId: String(groceryHdr._id), categoryId: String(dairy._id), mainImage: PHOTO, weight: "500 g", length: "10", breadth: "10", height: "10", ...over });

    it("no brand, a typed brand text, no RAM / Storage / Color and no key details: all fine", async () => {
      const res = await post(seller, grocery({ brand: "Amul" }));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(p.brand).toBe("Amul");
      expect(p.brandId).toBeNull();
      expect((await post(seller, grocery({ name: "No brand at all" }))).status).toBe(201);
    });

    it("when the admin made brands for the header, one can be picked from the list", async () => {
      const amul = await mkBrand({ name: "Amul", headerIds: JSON.stringify([String(groceryHdr._id)]) });
      const res = await post(seller, grocery({ brandId: String(amul._id), brand: "something else" }));
      expect(res.status).toBe(201);
      const p = await row(res.body.result._id);
      expect(String(p.brandId)).toBe(String(amul._id));
      expect(p.brand).toBe("Amul");
    });

    it("a brand of another header is refused here too, and an empty brandId makes it a plain text brand", async () => {
      const moto = await mkBrand();
      expect((await post(seller, grocery({ brandId: String(moto._id) }))).status).toBe(400);
      const ok = await post(seller, grocery({ brandId: "", brand: "Local Dairy" }));
      expect(ok.status).toBe(201);
      const p = await row(ok.body.result._id);
      expect([p.brandId, p.brand]).toEqual([null, "Local Dairy"]);
    });

    it("a normal Size / Color product on a normal header is untouched by the mobile rules", async () => {
      const res = await post(seller, grocery({
        variantOptions: JSON.stringify([{ name: "Size", values: ["S", "M"] }]),
        variants: JSON.stringify([{ options: { Size: "S" }, price: 100, salePrice: 0, stock: 3 }, { options: { Size: "M" }, price: 120, salePrice: 0, stock: 3 }]),
      }));
      expect(res.status).toBe(201);
    });
  });

  /* ---------------------------------------------------------------------------------- 8. editing */
  describe("8. editing a mobile", () => {
    it("a price / stock change alone (no variants sent) never trips the mobile rules and keeps the brand", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      const res = await put(seller, p._id, { description: "Updated text" });
      expect(res.status).toBe(200);
      const after = await row(p._id);
      expect(String(after.brandId)).toBe(String(brand._id));
      expect(after.brand).toBe("Motorola");
      expect(after.variants).toHaveLength(3);
    });

    it("the whole form saved again with new prices", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      const newVariants = VARIANTS.map((v) => ({ ...v, price: v.price + 1000, salePrice: v.salePrice + 500 }));
      const res = await put(seller, p._id, mobileFields(brand, { variants: JSON.stringify(newVariants) }));
      expect(res.status).toBe(200);
      const after = await row(p._id);
      expect(after.variants[0]).toMatchObject({ price: 13999, salePrice: 11499 });
    });

    it("changing the brand to another brand of the header; a wrong one is refused and nothing changes", async () => {
      const moto = await mkBrand();
      const sam = await mkBrand({ name: "Samsung" });
      const grocery = await mkBrand({ name: "Amul", headerIds: JSON.stringify([String(groceryHdr._id)]) });
      const p = await createMobile(moto);
      expect((await put(seller, p._id, { brandId: String(sam._id) })).status).toBe(200);
      expect((await row(p._id)).brand).toBe("Samsung");
      const bad = await put(seller, p._id, { brandId: String(grocery._id) });
      expect(bad.status).toBe(400);
      expect((await row(p._id)).brand).toBe("Samsung");
      const empty = await put(seller, p._id, { brandId: "" });
      expect(empty.status).toBe(400);
      expect(empty.body.message).toMatch(/choose the brand/i);
    });

    it("a brand switched off AFTER the product was made does not block editing that product", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      await putBrand(brand._id, { status: "inactive" });
      const res = await put(seller, p._id, mobileFields(brand, { description: "still editable" }));
      expect(res.status).toBe(200);
      // ... but another product cannot newly pick it
      expect((await post(seller, mobileFields(brand, { name: "Second" }))).status).toBe(400);
    });

    it("an old screen that sends only the brand text cannot break the link to the Brand master", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      await put(seller, p._id, { brand: "Mototola typo" });
      const after = await row(p._id);
      expect(after.brand).toBe("Motorola");
      expect(String(after.brandId)).toBe(String(brand._id));
    });

    it("new to refurbished and back: the details follow", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      const toRef = await put(seller, p._id, { conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Good (Grade B)", warrantyMonths: 3 }) });
      expect(toRef.status).toBe(200);
      expect((await row(p._id)).refurbishedDetails.grade).toBe("Good (Grade B)");
      const toNew = await put(seller, p._id, { conditionType: "new" });
      expect(toNew.status).toBe(200);
      const after = await row(p._id);
      expect(after.conditionType).toBe("new");
      expect(after.refurbishedDetails?.grade).toBeUndefined();
    });

    it("a variant row with the selling price above MRP is refused on edit", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      const res = await put(seller, p._id, mobileFields(brand, { variants: JSON.stringify([{ ...VARIANTS[0], salePrice: 99999 }]) }));
      expect(res.status).toBe(400);
      expect((await row(p._id)).variants).toHaveLength(3);
    });

    it("another seller cannot edit this seller's mobile", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      expect((await put(other, p._id, { description: "hack" })).status).toBe(404);
    });

    it("an old live product of a header that is turned into a Mobile header can still be saved for a price change", async () => {
      const grocery = await Category.create({ name: "Old Phones", slug: "old-phones", type: "header" });
      const cat = await Category.create({ name: "Basic", slug: "basic", type: "category", parentId: grocery._id });
      const res = await post(seller, { name: "Old Phone", price: "1000", stock: "3", headerId: String(grocery._id), categoryId: String(cat._id), mainImage: PHOTO, weight: "300 g", length: "10", breadth: "10", height: "10", brand: "Nokia" });
      expect(res.status).toBe(201);
      await Category.updateOne({ _id: grocery._id }, { $set: { productFormType: "mobile" } });
      const price = await put(seller, res.body.result._id, { price: "1200", stock: "4" });
      expect(price.status).toBe(200);
    });
  });

  /* ---------------------------------------------------------------------------------- 9. the customer side */
  describe("9. Brand Store link and page", () => {
    it("the product page carries the Brand Store link of an active brand (and the refurbished details)", async () => {
      const brand = await mkBrand({ name: "OnePlus", storeName: "OnePlus Store" });
      const p = await createMobile(brand, { conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Like New (Superb)", warrantyMonths: 6 }) });
      const res = await request(app).get(`/api/products/${p._id}`);
      expect(res.status).toBe(200);
      expect(res.body.result.brandStore).toEqual({ name: "OnePlus", slug: "oneplus-store", logo: "https://img.test/moto.png", storeName: "OnePlus Store" });
      expect(String(res.body.result.brandId)).toBe(String(brand._id));
      expect(res.body.result.conditionType).toBe("refurbished");
      expect(res.body.result.refurbishedDetails.grade).toBe("Like New (Superb)");
    });

    it("a switched-off brand shows no store link on the product page, and its store page is gone", async () => {
      const brand = await mkBrand();
      const p = await createMobile(brand);
      await putBrand(brand._id, { status: "inactive" });
      const res = await request(app).get(`/api/products/${p._id}`);
      expect(res.body.result.brandStore).toBeNull();
      expect((await request(app).get("/api/brands/store/motorola-store")).status).toBe(404);
    });

    it("a product without a brand master has no store link", async () => {
      const g = await post(seller, { name: "Milk", price: "50", stock: "10", headerId: String(groceryHdr._id), categoryId: String(dairy._id), mainImage: PHOTO, weight: "500 g", length: "10", breadth: "10", height: "10", brand: "Local" });
      const res = await request(app).get(`/api/products/${g.body.result._id}`);
      expect(res.body.result.brandStore).toBeNull();
      expect(res.body.result.brand).toBe("Local");
    });

    it("the store page data: banner, logo, store name, description", async () => {
      await mkBrand({ banner: "https://img.test/b.jpg", description: "The best phones", storeName: "Motorola Official" });
      const res = await request(app).get("/api/brands/store/motorola-store");
      expect(res.status).toBe(200);
      expect(res.body.result).toMatchObject({ name: "Motorola", storeName: "Motorola Official", banner: "https://img.test/b.jpg", logo: "https://img.test/moto.png", description: "The best phones" });
      expect((await request(app).get("/api/brands/store/does-not-exist")).status).toBe(404);
    });

    it("the Brand Store product list: all products of that brand only (new and refurbished), none of another brand", async () => {
      const moto = await mkBrand();
      const sam = await mkBrand({ name: "Samsung" });
      const a = await createMobile(moto, { name: "Moto A" });
      const b = await createMobile(moto, { name: "Moto B refurbished", conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Good (Grade B)", warrantyMonths: 3 }) });
      await createMobile(sam, { name: "Samsung A" });
      const res = await request(app).get(`/api/products?brandId=${moto._id}&conditionType=all&limit=50`);
      expect(res.status).toBe(200);
      const names = (res.body.result.products || res.body.result.items || res.body.result).map((x) => x.name).sort();
      expect(names).toEqual(["Moto A", "Moto B refurbished"]);
      expect(names).not.toContain("Samsung A");
      void a; void b;
      expect((await request(app).get("/api/products?brandId=abc")).status).toBe(400);
    });

    it("a refurbished phone is only a tag: it shows in the category and header lists together with the new ones", async () => {
      const brand = await mkBrand({ name: "TagBrand" });
      await createMobile(brand, { name: "Tag Phone New" });
      await createMobile(brand, { name: "Tag Phone Refurb", conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Good (Grade B)", warrantyMonths: 3 }) });
      const namesOf = (res) => (res.body.result.products || res.body.result.items || res.body.result).filter((x) => /^Tag Phone/.test(x.name)).map((x) => x.name + ":" + x.conditionType).sort();
      const both = ["Tag Phone New:new", "Tag Phone Refurb:refurbished"];
      // the main category page, the header page and a plain list: no conditionType asked = everything
      expect(namesOf(await request(app).get(`/api/products?categoryId=${phones._id}&limit=100`))).toEqual(both);
      expect(namesOf(await request(app).get(`/api/products?headerId=${mobileHdr._id}&limit=100`))).toEqual(both);
      expect(namesOf(await request(app).get("/api/products?limit=100"))).toEqual(both);
      expect(namesOf(await request(app).get("/api/products?search=Tag%20Phone&limit=100"))).toEqual(both);
      expect(namesOf(await request(app).get(`/api/products?categoryId=${phones._id}&conditionType=all&limit=100`))).toEqual(both);
      // asking for one kind still works (Brand Store tabs)
      expect(namesOf(await request(app).get(`/api/products?categoryId=${phones._id}&conditionType=new&limit=100`))).toEqual(["Tag Phone New:new"]);
      expect(namesOf(await request(app).get(`/api/products?categoryId=${phones._id}&conditionType=refurbished&limit=100`))).toEqual(["Tag Phone Refurb:refurbished"]);
    });

    it("the home header sections also include a refurbished phone", async () => {
      const brand = await mkBrand({ name: "TagBrand Two" });
      await createMobile(brand, { name: "Header Refurb Phone", conditionType: "refurbished", refurbishedDetails: JSON.stringify({ grade: "Excellent (Grade A)", warrantyMonths: 6 }) });
      const res = await request(app).get("/api/products/header-products");
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).toContain("Header Refurb Phone");
    });

    it("a draft or switched-off product is not on the Brand Store page", async () => {
      const moto = await mkBrand();
      await createMobile(moto, { name: "Live one" });
      await createMobile(moto, { name: "Draft one", mainImage: undefined });
      const res = await request(app).get(`/api/products?brandId=${moto._id}&conditionType=all&limit=50`);
      const names = (res.body.result.products || res.body.result.items || res.body.result).map((x) => x.name);
      expect(names).toEqual(["Live one"]);
    });
  });

  /* ---------------------------------------------------------------------------------- 10. the front photo */
  describe("10. the seller ticks which variant photo shows on the front", () => {
    const BUF = Buffer.from("x");
    // Blue = rows 0 and 2 (photos are uploaded once, on the first row: variantImage_0_*), Black = row 1
    const withPhotos = (req, names) => { for (const n of names) req.attach(n, BUF, PNG); return req; };
    const create = async (brand, over, fields) => {
      const res = await withPhotos(post(seller, mobileFields(brand, { mainImage: undefined, ...over })), fields);
      expect(res.status).toBe(201);
      return row(res.body.result._id);
    };
    const ALL = ["variantImage_0_0", "variantImage_0_1", "variantImage_1_0", "variantImage_1_1"];

    it("no tick: the first photo of the first variant is the front photo (as before)", async () => {
      const brand = await mkBrand();
      const p = await create(brand, {}, ALL);
      expect(p.mainImage).toBe(p.variants[0].images[0]);
    });

    it("tick a NEW photo of another colour: it becomes the front photo and no extra field is saved", async () => {
      const brand = await mkBrand();
      const p = await create(brand, { mainPhotoField: "variantImage_1_1" }, ALL);
      expect(p.variants[1].images).toHaveLength(2);
      expect(p.mainImage).toBe(p.variants[1].images[1]);          // the 2nd Black photo
      expect(p.mainImage).not.toBe(p.variants[0].images[0]);
      expect(p.mainPhotoField).toBeUndefined();
    });

    it("tick the 2nd photo of the first colour", async () => {
      const brand = await mkBrand();
      const p = await create(brand, { mainPhotoField: "variantImage_0_1" }, ALL);
      expect(p.mainImage).toBe(p.variants[0].images[1]);
    });

    it("a tick that points to no uploaded photo is ignored (falls back to the first photo)", async () => {
      const brand = await mkBrand();
      const p = await create(brand, { mainPhotoField: "variantImage_9_9" }, ALL);
      expect(p.mainImage).toBe(p.variants[0].images[0]);
    });

    it("editing: tick another SAVED photo (its link) and the front photo changes", async () => {
      const brand = await mkBrand();
      const p = await create(brand, {}, ALL);
      const wanted = p.variants[1].images[0];                     // first Black photo
      const saved = p.variants.map((v) => ({ ...v, _id: undefined }));
      const res = await put(seller, p._id, mobileFields(brand, { variants: JSON.stringify(saved), mainImage: wanted }));
      expect(res.status).toBe(200);
      expect((await row(p._id)).mainImage).toBe(wanted);
    });

    it("editing: add a NEW photo and tick it as the front photo", async () => {
      const brand = await mkBrand();
      const p = await create(brand, {}, ALL);
      const saved = p.variants.map((v) => ({ ...v, _id: undefined }));
      const req = put(seller, p._id, mobileFields(brand, { variants: JSON.stringify(saved), mainImage: undefined, mainPhotoField: "variantImage_1_0" }));
      const res = await withPhotos(req, ["variantImage_1_0"]);
      expect(res.status).toBe(200);
      const after = await row(p._id);
      expect(after.variants[1].images).toHaveLength(3);           // 2 saved + 1 new
      expect(after.mainImage).toBe(after.variants[1].images[2]);  // the new one, last in the list
    });

    it("editing without touching the tick keeps the front photo", async () => {
      const brand = await mkBrand();
      const p = await create(brand, { mainPhotoField: "variantImage_1_1" }, ALL);
      const res = await put(seller, p._id, { description: "Updated text" });
      expect(res.status).toBe(200);
      expect((await row(p._id)).mainImage).toBe(p.mainImage);
    });
  });
});

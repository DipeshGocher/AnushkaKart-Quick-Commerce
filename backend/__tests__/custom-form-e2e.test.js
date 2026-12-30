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
import { cleanCustomForm, checkCustomProduct } from "../app/services/product/customFormRules.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "custom-form-secret";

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

const LAPTOP = {
  fields: [
    { label: "Processor", type: "text", required: true },
    { label: "Touch screen", type: "yesno", required: false },
    { label: "Screen size", type: "dropdown", options: ["13 inch", "14 inch", "15.6 inch"], required: true },
  ],
  variantOptions: [
    { name: "RAM", values: ["8 GB", "16 GB"] },
    { name: "SSD", values: ["256 GB", "512 GB"] },
    { name: "Color", values: ["Grey", "Silver"], hasImages: true },
  ],
};

/* ------------------------------------------------------------------ the rules alone (no database) */
describe("custom form: cleaning what the admin sent", () => {
  it("keeps a good form, trims, drops duplicates", () => {
    const f = cleanCustomForm({
      fields: [{ label: "  Processor ", type: "text", required: "true" }, { label: "Size", type: "dropdown", options: "S, M, m, L" }],
      variantOptions: [{ name: " RAM ", values: ["8 GB", "8 gb", "16 GB"] }],
    });
    expect(f.fields).toEqual([
      { label: "Processor", type: "text", options: [], required: true },
      { label: "Size", type: "dropdown", options: ["S", "M", "L"], required: false },
    ]);
    expect(f.variantOptions).toEqual([{ name: "RAM", values: ["8 GB", "16 GB"], hasImages: false }]);
  });
  it("an unknown field type becomes text", () => {
    expect(cleanCustomForm({ fields: [{ label: "A", type: "weird" }], variantOptions: [{ name: "Size" }] }).fields[0].type).toBe("text");
  });
  it("refuses a form without variant options, a nameless / double field, a dropdown without choices, two photo options, too many", () => {
    expect(() => cleanCustomForm({ fields: [], variantOptions: [] })).toThrow(/at least one variant option/i);
    expect(() => cleanCustomForm(null)).toThrow(/empty/i);
    expect(() => cleanCustomForm({ fields: [{ label: " " }], variantOptions: [{ name: "Size" }] })).toThrow(/no name/i);
    expect(() => cleanCustomForm({ fields: [{ label: "A" }, { label: "a" }], variantOptions: [{ name: "Size" }] })).toThrow(/twice/i);
    expect(() => cleanCustomForm({ fields: [{ label: "A", type: "dropdown", options: ["x"] }], variantOptions: [{ name: "Size" }] })).toThrow(/at least 2/i);
    expect(() => cleanCustomForm({ fields: [], variantOptions: [{ name: "A", hasImages: true }, { name: "B", hasImages: true }] })).toThrow(/Only one/i);
    expect(() => cleanCustomForm({ fields: [], variantOptions: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }] })).toThrow(/at most 3/i);
    expect(() => cleanCustomForm({ fields: [], variantOptions: [{ name: "A" }, { name: "a" }] })).toThrow(/twice/i);
    expect(() => cleanCustomForm({ fields: Array.from({ length: 21 }, (_, i) => ({ label: `F${i}` })), variantOptions: [{ name: "A" }] })).toThrow(/at most 20/i);
  });
});

describe("custom form: checking a product", () => {
  const form = cleanCustomForm(LAPTOP);
  const good = {
    variantOptions: [{ name: "RAM" }, { name: "SSD" }, { name: "Color", hasImages: true }],
    variants: [{ options: { RAM: "8 GB", SSD: "256 GB", Color: "Grey" }, price: 50000, salePrice: 45000, stock: 3 }],
    specifications: [{ key: "Processor", value: "i5" }, { key: "Screen size", value: "14 inch" }],
  };
  it("a good product passes", () => expect(() => checkCustomProduct(good, form)).not.toThrow());
  it("needs exactly the options of the form", () => {
    expect(() => checkCustomProduct({ ...good, variantOptions: good.variantOptions.slice(0, 2) }, form)).toThrow(/variant options: RAM, SSD, Color/);
    expect(() => checkCustomProduct({ ...good, variantOptions: [...good.variantOptions, { name: "Extra" }] }, form)).toThrow(/exactly/);
    expect(() => checkCustomProduct({ ...good, variantOptions: [{ name: "RAM" }, { name: "SSD" }, { name: "Color" }] }, form)).toThrow(/photos belong to/i);
  });
  it("needs prices, a value for each option, a required field, valid dropdown / yes-no values", () => {
    const v = (o) => ({ ...good, variants: [{ ...good.variants[0], ...o }] });
    expect(() => checkCustomProduct(v({ salePrice: 60000 }), form)).toThrow(/can not be more/);
    expect(() => checkCustomProduct(v({ price: 0 }), form)).toThrow(/MRP/);
    expect(() => checkCustomProduct(v({ stock: 1.5 }), form)).toThrow(/stock/);
    expect(() => checkCustomProduct(v({ options: { RAM: "8 GB", SSD: "", Color: "Grey" } }), form)).toThrow(/SSD/);
    expect(() => checkCustomProduct({ ...good, specifications: [{ key: "Screen size", value: "14 inch" }] }, form)).toThrow(/Processor/);
    expect(() => checkCustomProduct({ ...good, specifications: [...good.specifications.slice(0, 1), { key: "Screen size", value: "99 inch" }] }, form)).toThrow(/listed values/);
    expect(() => checkCustomProduct({ ...good, specifications: [...good.specifications, { key: "touch SCREEN", value: "maybe" }] }, form)).toThrow(/Yes or No/);
    expect(() => checkCustomProduct({ ...good, specifications: [...good.specifications, { key: "Touch screen", value: "yes" }] }, form)).not.toThrow();
    expect(() => checkCustomProduct({ ...good, variants: [] }, form)).toThrow(/at least one variant/);
  });
});

/* ------------------------------------------------------------------ real DB */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);
const PHOTO = "https://img.test/photo.jpg";
const PNG = Buffer.from("89504e470d0a1a0a", "hex");

(RUN ? describe : describe.skip)("Custom form - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  let seller, hdr, cat, stdHdr, stdCat, mobHdr;
  let n = 0;
  const sellerTok = (id) => `Bearer ${jwt.sign({ id: String(id), role: "seller" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const adminTok = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const forms = "/api/admin/categories/product-forms";
  const createForm = (body, tok = adminTok) => request(app).post(forms).set("Authorization", tok).send(body);
  const listForms = async () => (await request(app).get(forms).set("Authorization", adminTok)).body.result;
  const editForm = (id, body) => request(app).put(`${forms}/${id}`).set("Authorization", adminTok).send(body);
  const removeForm = (id) => request(app).delete(`${forms}/${id}`).set("Authorization", adminTok);
  const useForm = (headerId, formId) => request(app).put(`/api/admin/categories/${headerId}`).set("Authorization", adminTok).field("productFormId", String(formId));
  const header = (id) => Category.findById(id).lean();
  // make a form and give it to a header
  const saveForm = async (headerId, body, name = "Laptop") => {
    const made = await createForm({ name, ...body });
    await useForm(headerId, made.body.result._id);
    return made.body.result;
  };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `custom_form_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    n += 1;
    seller = await Seller.create({ name: "Tech", email: `c${Date.now()}${n}@x.com`, phone: `96${String(Date.now()).slice(-6)}${n}0`.slice(0, 10), password: "Password@123", shopName: "Tech", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.8, 22.7] } });
    hdr = await Category.create({ name: "Laptops", slug: "laptops", type: "header", adminCommissionValue: 5 });
    cat = await Category.create({ name: "Gaming", slug: "gaming", type: "category", parentId: hdr._id });
    stdHdr = await Category.create({ name: "Fashion", slug: "fashion", type: "header", adminCommissionValue: 10 });
    stdCat = await Category.create({ name: "Shirts", slug: "shirts", type: "category", parentId: stdHdr._id });
    mobHdr = await Category.create({ name: "Mobiles", slug: "mobiles", type: "header", adminCommissionValue: 2, productFormType: "mobile" });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  describe("1. admin builds the list of forms", () => {
    it("a form is made without a category, then the same form serves several categories", async () => {
      const made = await createForm({ name: "  Gaming   Laptop ", ...LAPTOP });
      expect(made.status).toBe(201);
      expect(made.body.result.name).toBe("Gaming Laptop");
      expect(made.body.result.fields.map((f) => f.label)).toEqual(["Processor", "Touch screen", "Screen size"]);
      expect((await header(hdr._id)).productFormType).toBe("standard"); // saving a form changes no category
      const id = made.body.result._id;
      expect((await useForm(hdr._id, id)).status).toBe(200);
      expect((await useForm(stdHdr._id, id)).status).toBe(200);
      for (const h of [await header(hdr._id), await header(stdHdr._id)]) {
        expect(h.productFormType).toBe("custom");
        expect(h.customForm.title).toBe("Gaming Laptop");
        expect(h.customForm.variantOptions[2].hasImages).toBe(true);
      }
      const tree = await request(app).get("/api/categories?tree=true&catalogType=all&_t=1");
      const th = (tree.body.results || tree.body.result || []).find((c) => c.slug === "laptops");
      expect(th.productFormType).toBe("custom");
      expect(th.customForm.fields).toHaveLength(3);
      const row = (await listForms()).forms.find((f) => f._id === id);
      expect(row.usedBy.sort()).toEqual(["Fashion", "Laptops"]);
    });
    it("editing a form changes every category using it; deleting it gives them the normal form", async () => {
      const made = await saveForm(hdr._id, LAPTOP);
      await useForm(stdHdr._id, made._id);
      const edit = await editForm(made._id, { name: "Notebook", ...LAPTOP, fields: [{ label: "Weight", type: "text" }] });
      expect(edit.status).toBe(200);
      for (const h of [await header(hdr._id), await header(stdHdr._id)]) {
        expect(h.customForm.title).toBe("Notebook");
        expect(h.customForm.fields.map((f) => f.label)).toEqual(["Weight"]);
      }
      expect((await removeForm(made._id)).status).toBe(200);
      for (const h of [await header(hdr._id), await header(stdHdr._id)]) {
        expect(h.productFormType).toBe("standard");
        expect(h.customForm).toBeNull();
        expect(h.productFormId).toBeNull();
      }
      expect((await listForms()).forms.map((f) => f.name)).not.toContain("Notebook");
    });
    it("a bad form, a missing name or a name used twice is refused", async () => {
      expect((await createForm({ name: "X", fields: [], variantOptions: [] })).body.message).toMatch(/variant option/i);
      expect((await createForm({ ...LAPTOP })).body.message).toMatch(/name/i);
      expect((await createForm({ name: "Laptop", ...LAPTOP })).status).toBe(201);
      const twice = await createForm({ name: "laptop", ...LAPTOP });
      expect(twice.status).toBe(400);
      expect(twice.body.message).toMatch(/already a form/i);
    });
    it("only an admin; a form that is gone can not be picked; only header categories use forms", async () => {
      expect((await createForm({ name: "A", ...LAPTOP }, sellerTok(seller._id))).status).toBe(403);
      expect((await request(app).post(forms).send({ name: "A", ...LAPTOP })).status).toBe(401);
      expect((await useForm(hdr._id, new mongoose.Types.ObjectId())).status).toBe(400);
      const made = (await createForm({ name: "A", ...LAPTOP })).body.result;
      await useForm(cat._id, made._id);
      expect((await header(cat._id)).productFormType).toBe("standard");
    });
    it("the Mobile, Grocery and Accessories rows are there; an unchanged Mobile keeps its own seller screen", async () => {
      const { forms: rows } = await listForms();
      expect(rows.map((f) => f.name)).toEqual(expect.arrayContaining(["Mobile form", "Grocery form", "Accessories"]));
      expect((await listForms()).forms).toHaveLength(rows.length); // nothing is created twice
      const mobile = rows.find((f) => f.name === "Mobile form");
      expect(mobile.usedBy).toEqual(["Mobiles"]); // a header that already used the mobile form is linked
      const same = await editForm(mobile._id, { name: "Phones", fields: mobile.fields, variantOptions: mobile.variantOptions });
      expect(same.body.result.ownScreen).toBe(true); // saved without a change
      expect((await header(mobHdr._id)).productFormType).toBe("mobile");

      const changed = await editForm(mobile._id, { name: "Phones", fields: [...mobile.fields, { label: "Weight", type: "text" }], variantOptions: mobile.variantOptions });
      expect(changed.body.result.changed).toBe(true);
      expect((await header(mobHdr._id)).productFormType).toBe("custom");

      const back = await request(app).post(`${forms}/${mobile._id}/restore`).set("Authorization", adminTok);
      expect(back.status).toBe(200);
      const h = await header(mobHdr._id);
      expect(h.productFormType).toBe("mobile");
      expect(h.customForm).toBeNull();
    });
    it("a deleted ready row stays deleted, and Mobile can be brought back", async () => {
      const { forms: rows } = await listForms();
      for (const name of ["Mobile form", "Accessories"]) await removeForm(rows.find((f) => f.name === name)._id);
      expect((await header(mobHdr._id)).productFormType).toBe("standard");
      const after = await listForms();
      expect(after.forms.map((f) => f.name)).toEqual(["Grocery form"]);
      expect(after.removed.map((f) => f.name)).toEqual(["Mobile form"]);
      await request(app).post(`${forms}/${after.removed[0]._id}/restore`).set("Authorization", adminTok);
      expect((await listForms()).forms.map((f) => f.name)).toContain("Mobile form");
    });
    it("a form saved on a category before the list existed comes into the list once, with the same fields", async () => {
      const acc = await Category.create({ name: "Accessories", slug: "acc", type: "header", productFormType: "custom", customForm: cleanCustomForm(LAPTOP) });
      const { forms: rows } = await listForms();
      await listForms();
      const mine = (await listForms()).forms.filter((f) => f.name === "Accessories");
      expect(mine).toHaveLength(1); // it takes the place of the ready Accessories row
      expect(mine[0].fields.map((f) => f.label)).toEqual(["Processor", "Touch screen", "Screen size"]);
      expect(mine[0].usedBy).toEqual(["Accessories"]);
      expect(rows.filter((f) => f.name.startsWith("Accessories"))).toHaveLength(1);
      expect((await header(acc._id)).productFormType).toBe("custom");
    });
    it("editing the category keeps the form; picking Normal removes it", async () => {
      const made = await saveForm(hdr._id, LAPTOP);
      const keep = await request(app).put(`/api/admin/categories/${hdr._id}`).set("Authorization", adminTok).field("name", "Laptops & PCs").field("productFormType", "custom");
      expect(keep.status).toBe(200);
      expect((await header(hdr._id)).productFormType).toBe("custom");
      expect((await useForm(hdr._id, "")).status).toBe(200);
      const h = await header(hdr._id);
      expect(h.productFormType).toBe("standard");
      expect(h.customForm).toBeNull();
      expect((await listForms()).forms.map((f) => f._id)).toContain(made._id);
    });
    it("a header without a form can not be set to custom by the old field", async () => {
      const r = await request(app).put(`/api/admin/categories/${stdHdr._id}`).set("Authorization", adminTok).field("productFormType", "custom");
      expect(r.status).toBe(200);
      expect((await header(stdHdr._id)).productFormType).toBe("standard");
    });
  });

  describe("2. seller adds a product of the custom header", () => {
    const AXES = [{ name: "RAM", values: ["8 GB"], hasImages: false }, { name: "SSD", values: ["256 GB", "512 GB"], hasImages: false }, { name: "Color", values: ["Grey"], hasImages: true }];
    const VARS = [
      { options: { RAM: "8 GB", SSD: "256 GB", Color: "Grey" }, price: 55000, salePrice: 50000, stock: 4 },
      { options: { RAM: "8 GB", SSD: "512 GB", Color: "Grey" }, price: 65000, salePrice: 60000, stock: 2 },
    ];
    const SPECS = [{ key: "Processor", value: "Core i5" }, { key: "Screen size", value: "14 inch" }, { key: "Touch screen", value: "No" }];
    const fields = (over = {}) => ({
      name: "Acer Nitro 5", headerId: String(hdr._id), categoryId: String(cat._id),
      variantOptions: JSON.stringify(AXES), variants: JSON.stringify(VARS), specifications: JSON.stringify(SPECS),
      mainImage: PHOTO, weight: "2000 g", length: "40", breadth: "30", height: "5", ...over,
    });
    const post = (f, files = []) => {
      const r = request(app).post("/api/products").set("Authorization", sellerTok(seller._id));
      for (const [k, v] of Object.entries(f)) if (v !== undefined) r.field(k, v);
      for (const k of files) r.attach(k, PNG, "a.png");
      return r;
    };
    const put = (id, f) => {
      const r = request(app).put(`/api/products/${id}`).set("Authorization", sellerTok(seller._id));
      for (const [k, v] of Object.entries(f)) if (v !== undefined) r.field(k, v);
      return r;
    };
    beforeEach(async () => { await saveForm(hdr._id, LAPTOP); });

    it("creates with the options and details of the admin's form", async () => {
      const res = await post(fields({ mainImage: undefined }), ["variantImage_0_0"]);
      expect(res.status).toBe(201);
      const row = await Product.findById(res.body.result._id).lean();
      expect(row.variantOptions.map((a) => a.name)).toEqual(["RAM", "SSD", "Color"]);
      expect(row.variants).toHaveLength(2);
      expect(row.specifications.find((s) => s.key === "Processor").value).toBe("Core i5");
      expect(row.conditionType).toBe("new");
    });
    it("is refused with a plain sentence when something of the form is missing or wrong", async () => {
      const cases = [
        [fields({ specifications: JSON.stringify([{ key: "Screen size", value: "14 inch" }]) }), /Processor/],
        [fields({ specifications: JSON.stringify([{ key: "Processor", value: "i5" }, { key: "Screen size", value: "30 inch" }]) }), /listed values/],
        [fields({ variantOptions: JSON.stringify([{ name: "Size", values: ["M"] }]), variants: JSON.stringify([{ options: { Size: "M" }, price: 10, salePrice: 9, stock: 1 }]) }), /variant options: RAM, SSD, Color/],
        [fields({ variants: JSON.stringify([{ ...VARS[0], salePrice: 70000 }]) }), /more than/i],
        [fields({ variants: JSON.stringify([{ ...VARS[0], options: { RAM: "8 GB", SSD: "", Color: "Grey" } }]) }), /SSD/],
      ];
      for (const [f, re] of cases) {
        const res = await post(f, ["variantImage_0_0"]);
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(re);
      }
      expect(await Product.countDocuments()).toBe(0);
    });
    it("a seller may type a value that is not in the suggestions (RAM 12 GB)", async () => {
      const vars = [{ options: { RAM: "12 GB", SSD: "1 TB", Color: "Pink" }, price: 90000, salePrice: 85000, stock: 1 }];
      const axes = [{ name: "RAM", values: ["12 GB"] }, { name: "SSD", values: ["1 TB"] }, { name: "Color", values: ["Pink"], hasImages: true }];
      const res = await post(fields({ variantOptions: JSON.stringify(axes), variants: JSON.stringify(vars) }), ["variantImage_0_0"]);
      expect(res.status).toBe(201);
    });
    it("edit: the check runs again when the details change", async () => {
      const created = await post(fields({ mainImage: undefined }), ["variantImage_0_0"]);
      expect(created.status).toBe(201);
      const id = created.body.result._id;
      const bad = await put(id, { specifications: JSON.stringify([{ key: "Processor", value: " " }, { key: "Screen size", value: "14 inch" }]) });
      expect(bad.status).toBe(400);
      expect(bad.body.message).toMatch(/Processor/);
      const ok = await put(id, { specifications: JSON.stringify([{ key: "Processor", value: "Core i7" }, { key: "Screen size", value: "15.6 inch" }]) });
      expect(ok.status).toBe(200);
      expect((await Product.findById(id).lean()).specifications.find((s) => s.key === "Processor").value).toBe("Core i7");
      // a price-only edit does not need the details again
      const price = await put(id, { name: "Acer Nitro 5 (2026)" });
      expect(price.status).toBe(200);
    });
    it("other headers are not affected; a header whose form was removed is normal again", async () => {
      const std = await post({ name: "Blue Shirt", price: "500", stock: "5", headerId: String(stdHdr._id), categoryId: String(stdCat._id), mainImage: PHOTO, weight: "300 g", length: "10", breadth: "10", height: "10" });
      expect(std.status).toBe(201);
      await useForm(hdr._id, "");
      const plain = await post({ name: "Laptop bag", price: "900", stock: "5", headerId: String(hdr._id), categoryId: String(cat._id), mainImage: PHOTO, weight: "300 g", length: "10", breadth: "10", height: "10" });
      expect(plain.status).toBe(201);
    });
    it("a header with productFormType custom but an empty form is treated as normal (no product slips through unchecked)", async () => {
      await Category.updateOne({ _id: hdr._id }, { $set: { customForm: null, productFormType: "custom" } });
      const plain = await post({ name: "Laptop bag", price: "900", stock: "5", headerId: String(hdr._id), categoryId: String(cat._id), mainImage: PHOTO, weight: "300 g", length: "10", breadth: "10", height: "10" });
      expect(plain.status).toBe(201);
    });
  });

  describe("3. the old Excel bulk upload of products is gone", () => {
    it("the routes do not exist any more", async () => {
      const a = await request(app).get("/api/products/bulk/template").set("Authorization", sellerTok(seller._id));
      expect([400, 404]).toContain(a.status);
      const b = await request(app).post("/api/products/bulk/preview").set("Authorization", sellerTok(seller._id)).attach("file", Buffer.from("PK"), "x.xlsx");
      expect(b.status).toBe(404);
    });
  });
});

import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import axios from "axios";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import jwt from "jsonwebtoken";
import Seller from "../app/models/seller.js";
import Category from "../app/models/category.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "seller-docs-secret";
delete process.env.SHIPROCKET_EMAIL;
delete process.env.SHIPROCKET_PASSWORD;

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

// Photos are not sent to Cloudinary in the test: the mock answers with a link made from the file name.
const uploaded = [];
const realMedia = await import("../app/services/mediaService.js");
jest.unstable_mockModule("../app/services/mediaService.js", () => ({
  ...realMedia,
  default: realMedia.default,
  uploadToCloudinary: jest.fn(async (buffer, folder) => {
    const url = `https://cdn.test/${folder}/${uploaded.length + 1}.bin`;
    uploaded.push({ url, bytes: buffer.length });
    return url;
  }),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");
const { formatSellerApplication } = await import("../app/services/admin/shared/sellerAdminUtils.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

const GST = "27AAPFU0939F1ZV";
const GST2 = "29AAGCB7383J1Z4";
const JPG = { filename: "photo.jpg", contentType: "image/jpeg" };
const PNG = { filename: "photo.png", contentType: "image/png" };
const PDF = { filename: "doc.pdf", contentType: "application/pdf" };
const REQUIRED = {
  sellerPhoto: "Seller photo",
  businessProof: "Business proof",
  panCard: "PAN Card photo",
  aadhaarFront: "Aadhaar Card photo (front)",
  aadhaarBack: "Aadhaar Card photo (back)",
  shopPhoto: "Shop photo",
};

/**
 * Seller registration with the verification documents the client asked for: PAN card photo, Aadhaar front and
 * back, shop photo, GST number (mandatory) and GST certificate (optional). Real files are sent as a form.
 */
(RUN ? describe : describe.skip)("seller signup: verification documents - real DB", () => {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  setupRoutes(app);
  let n = 0;
  const H = {}; // the categories made for each test
  const ids = (...cats) => JSON.stringify(cats.map((c) => String(c._id)));

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `seller_docs_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    jest.spyOn(axios, "post").mockRejectedValue(new Error("no network in this test"));
    uploaded.length = 0;
    await Seller.deleteMany({});
    await Category.deleteMany({});
    // what a seller can choose at signup: normal active Headers (not "All", not inactive, not refurbished, not a Main category)
    const mk = (name, slug, extra = {}) => Category.create({ name, slug, type: "header", sortOrder: extra.sortOrder ?? 1, ...extra });
    H.mobiles = await mk("Mobiles", "mobiles", { sortOrder: 2 });
    H.electronics = await mk("Electronics", "electronics", { sortOrder: 1 });
    H.all = await mk("All", "all", { sortOrder: 0 });
    H.inactive = await mk("Old Stuff", "old-stuff", { status: "inactive" });
    H.refurb = await mk("Refurb", "refurb", { catalogType: "refurbished" });
    H.main = await Category.create({ name: "Apple", slug: "apple", type: "category", parentId: H.mobiles._id });
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const small = (bytes = 2048) => Buffer.alloc(bytes, 1);
  const person = () => {
    n += 1;
    return { email: `owner${Date.now()}${n}@example.com`, phone: `98${String(Date.now()).slice(-6)}${String(n).padStart(2, "0")}`.slice(0, 10) };
  };

  /** build the signup form; `skip` leaves out files / fields, `files` adds or replaces files */
  const signup = ({ skip = [], fields = {}, files = {}, gst = GST, who = person() } = {}) => {
    const req = request(app).post("/api/seller/signup");
    const body = {
      name: "Seller Owner", email: who.email, phone: who.phone, password: "secret123", shopName: "Noyo Mart",
      businessProofType: "trade_license", lat: "25.4484", lng: "78.5685", sellingHeaders: ids(H.mobiles), category: "Groceries", address: "MG Road, Civil Lines", locality: "Civil Lines", city: "Jhansi", state: "Uttar Pradesh", pincode: "284001",
      ...(gst === null ? {} : { gstNumber: gst }), ...fields,
    };
    for (const [k, v] of Object.entries(body)) if (!skip.includes(k) && v !== undefined) req.field(k, v);
    const allFiles = {
      sellerPhoto: [small(), JPG], businessProof: [small(), PDF], panCard: [small(), JPG], aadhaarFront: [small(), JPG], aadhaarBack: [small(), PNG], shopPhoto: [small(), JPG],
      ...files,
    };
    for (const [k, v] of Object.entries(allFiles)) if (!skip.includes(k) && v) req.attach(k, v[0], v[1]);
    return req;
  };

  it("registers with every required photo and the GST number: saved as a pending application", async () => {
    const who = person();
    const res = await signup({ who });
    expect(res.status).toBe(201);
    expect(res.body.result).toMatchObject({ applicationStatus: "pending", requiresApproval: true });
    const seller = await Seller.findOne({ phone: who.phone }).lean();
    expect(seller.gstNumber).toBe(GST);
    expect(Object.keys(seller.documents).sort()).toEqual(["aadhaarBack", "aadhaarFront", "businessProof", "panCard", "sellerPhoto", "shopPhoto"]);
    for (const k of Object.keys(REQUIRED)) expect(seller.documents[k]).toMatch(/^https:\/\/cdn\.test\//);
    expect(seller.documents.gstCertificate).toBeUndefined(); // optional, not sent
    expect(seller).toMatchObject({ applicationStatus: "pending", isVerified: false, isActive: false });
    expect(uploaded).toHaveLength(6);
    expect(seller.location.coordinates).toEqual([78.5685, 25.4484]); // the pin: [longitude, latitude]
  });

  it("the GST certificate is optional: with it, it is saved too", async () => {
    const who = person();
    const res = await signup({ who, files: { gstCertificate: [small(), PDF] } });
    expect(res.status).toBe(201);
    const seller = await Seller.findOne({ phone: who.phone }).lean();
    expect(seller.documents.gstCertificate).toMatch(/^https:\/\/cdn\.test\//);
    expect(uploaded).toHaveLength(7);
  });

  it.each(Object.entries(REQUIRED))("%s left out: refused and the message names it (%s)", async (field, label) => {
    const res = await signup({ skip: [field] });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/mandatory/i);
    expect(res.body.message).toContain(label);
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("several missing: all of them are listed in one message", async () => {
    const res = await signup({ skip: ["panCard", "aadhaarBack", "shopPhoto"] });
    expect(res.status).toBe(400);
    for (const label of ["PAN Card photo", "Aadhaar Card photo (back)", "Shop photo"]) expect(res.body.message).toContain(label);
    expect(res.body.message).not.toContain("Business proof");
  });

  it("no document at all: refused", async () => {
    const res = await signup({ skip: Object.keys(REQUIRED) });
    expect(res.status).toBe(400);
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("GST number left empty: refused with 'mandatory'", async () => {
    const res = await signup({ gst: null });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("GST number is mandatory. Please fill it.");
    const blank = await signup({ gst: "   " });
    expect(blank.status).toBe(400);
    expect(blank.body.message).toMatch(/mandatory/);
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("a wrong GST number is refused: wrong length, wrong shape, wrong check character", async () => {
    for (const bad of ["27AAPFU0939F1Z", "ABCDEFGHIJKLMNO", "27AAPFU0939F1ZX", "1234567890123456"]) {
      const res = await signup({ gst: bad });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/GST number/);
    }
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("the GST number is saved in capital letters, spaces removed", async () => {
    const who = person();
    expect((await signup({ who, gst: " 27aapfu0939f1zv " })).status).toBe(201);
    expect((await Seller.findOne({ phone: who.phone }).lean()).gstNumber).toBe(GST);
  });

  it("one GST number can be used by one seller only", async () => {
    expect((await signup()).status).toBe(201);
    const again = await signup({ gst: "27aapfu0939f1zv" });
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/GST number is already registered/);
    expect((await signup({ gst: GST2 })).status).toBe(201);
    expect(await Seller.countDocuments({})).toBe(2);
  });

  it("file types: a PDF is fine for papers but the shop photo must be a photo", async () => {
    expect((await signup({ files: { panCard: [small(), PDF], aadhaarFront: [small(), PDF] } })).status).toBe(201);
    const sellerPdf = await signup({ files: { sellerPhoto: [small(), PDF] } });
    expect(sellerPdf.status).toBe(400);
    expect(sellerPdf.body.message).toMatch(/Seller photo.*photo \(JPG, PNG or WEBP\)/);
    const shopPdf = await signup({ files: { shopPhoto: [small(), PDF] } });
    expect(shopPdf.status).toBe(400);
    expect(shopPdf.body.message).toMatch(/Shop photo.*photo \(JPG, PNG or WEBP\)/);
    const text = await signup({ files: { panCard: [small(), { filename: "x.txt", contentType: "text/plain" }] } });
    expect(text.status).toBe(400);
    expect(text.body.message).toMatch(/PAN Card photo.*photo or a PDF/);
    const exe = await signup({ files: { aadhaarBack: [small(), { filename: "x.exe", contentType: "application/octet-stream" }] } });
    expect(exe.status).toBe(400);
    expect(await Seller.countDocuments({})).toBe(1);
  });

  it("a file bigger than 5 MB is refused with a clear message", async () => {
    const res = await signup({ files: { shopPhoto: [small(5 * 1024 * 1024 + 10), JPG] } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/smaller than 5 MB/);
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("business proof type is mandatory (dropdown): empty or unknown is refused", async () => {
    const empty = await signup({ skip: ["businessProofType"] });
    expect(empty.status).toBe(400);
    expect(empty.body.message).toBe("Business proof type is mandatory. Please select it.");
    const unknown = await signup({ fields: { businessProofType: "my_own_paper" } });
    expect(unknown.status).toBe(400);
    expect(unknown.body.message).toMatch(/valid business proof type/);
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it.each(["trade_license", "shop_establishment", "udyam", "gst_certificate", "fssai", "company_registration", "other"])("business proof type %s is accepted and saved", async (type) => {
    const who = person();
    const res = await signup({ who, gst: type === "udyam" ? GST2 : GST, fields: { businessProofType: type } });
    expect(res.status).toBe(201);
    expect((await Seller.findOne({ phone: who.phone }).lean()).businessProofType).toBe(type);
  });

  it("an older application that sent a Trade License is still complete for the admin", () => {
    const old = formatSellerApplication({ _id: "y", address: "a", gstNumber: GST, category: "Grocery", location: { type: "Point", coordinates: [78.5, 25.4] }, documents: { sellerPhoto: "https://x/me.jpg", tradeLicense: "https://x/t.pdf", panCard: "https://x/p.jpg", aadhaarFront: "https://x/f.jpg", aadhaarBack: "https://x/b.jpg", shopPhoto: "https://x/s.jpg" } });
    expect(old.missingInfo).toBe(false);
    expect(old.sells).toEqual(["Grocery"]); // an old seller shows the one text he had
    // and one that never said what he sells is flagged
    expect(formatSellerApplication({ _id: "z", address: "a", gstNumber: GST, location: { type: "Point", coordinates: [78.5, 25.4] }, documents: { sellerPhoto: "https://x/me.jpg", businessProof: "https://x/b.pdf", panCard: "https://x/p.jpg", aadhaarFront: "https://x/f.jpg", aadhaarBack: "https://x/b.jpg", shopPhoto: "https://x/s.jpg" } }).missingInfo).toBe(true);
  });

  it("the shop must be pinned on the map: no pin, or a pin that is not numbers, is refused", async () => {
    for (const fields of [{ lat: undefined, lng: undefined }, { lat: "25.44" , lng: undefined }, { lat: "", lng: "" }, { lat: "abc", lng: "78.5" }]) {
      const res = await signup({ fields });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Shop location on the map is mandatory. Please pin your shop.");
    }
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("the seller photo can NOT be changed from the profile (the profile update ignores it, and every other document)", async () => {
    const who = person();
    expect((await signup({ who })).status).toBe(201);
    const before = await Seller.findOne({ phone: who.phone });
    await Seller.updateOne({ _id: before._id }, { $set: { isVerified: true, isActive: true, applicationStatus: "approved" } });
    const token = jwt.sign({ id: String(before._id), role: "seller" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    const res = await request(app).put("/api/seller/profile").set("Authorization", `Bearer ${token}`)
      .send({ shopName: "New Shop Name", documents: { sellerPhoto: "https://evil.example/me.jpg", panCard: "https://evil.example/pan.jpg" }, sellerPhoto: "https://evil.example/me.jpg", gstNumber: "29AAGCB7383J1Z4" });
    expect(res.status).toBe(200);
    const after = await Seller.findOne({ phone: who.phone }).lean();
    expect(after.shopName).toBe("New Shop Name"); // normal profile edits still work
    expect(after.documents.sellerPhoto).toBe(before.documents.sellerPhoto);
    expect(after.documents.panCard).toBe(before.documents.panCard);
    expect(after.gstNumber).toBe(GST);
    // and a photo upload on the profile route is not something that exists
    const upload = await request(app).put("/api/seller/profile").set("Authorization", `Bearer ${token}`).attach("sellerPhoto", small(), JPG);
    expect((await Seller.findOne({ phone: who.phone }).lean()).documents.sellerPhoto).toBe(before.documents.sellerPhoto);
    expect(upload.status).toBeDefined();
  });

  it("the whole journey: register -> admin sees the application -> approve -> the seller logs in with the data kept", async () => {
    const admin = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
    const who = person();
    expect((await signup({ who, fields: { shopName: "Journey Mart" } })).status).toBe(201);

    // waiting for the admin: no login yet
    const early = await request(app).post("/api/seller/login").send({ emailOrPhone: who.phone, password: "secret123" });
    expect(early.status).toBe(403);
    expect(early.body.message).toMatch(/pending admin approval/i);

    // the admin sees everything that was sent
    const list = await request(app).get("/api/admin/sellers/pending").set("Authorization", admin);
    expect(list.status).toBe(200);
    const item = list.body.result.items.find((x) => x.shopName === "Journey Mart");
    expect(item).toBeTruthy();
    expect(item.gstNumber).toBe(GST);
    expect(item.businessProofType).toBe("trade_license");
    expect(item.missingInfo).toBe(false);
    expect(item.sells).toEqual(["Mobiles"]);
    expect(list.body.result.stats.missingInfo).toBe(0);
    const labels = item.documentFiles.map((d) => d.label).sort();
    expect(labels).toEqual(["Aadhaar (back)", "Aadhaar (front)", "Business Proof: Trade License", "PAN Card", "Seller Photo", "Shop Photo"]);
    expect(item.documentFiles.every((d) => d.isViewable && d.url.startsWith("https://cdn.test/"))).toBe(true);

    // approve -> login works and the profile keeps the registration data
    const ok = await request(app).patch(`/api/admin/sellers/approve/${item.id}`).set("Authorization", admin);
    expect(ok.status).toBe(200);
    const login = await request(app).post("/api/seller/login").send({ emailOrPhone: who.email, password: "secret123" });
    expect(login.status).toBe(200);
    const token = login.body.result.token;
    expect(token).toBeTruthy();
    const profile = await request(app).get("/api/seller/profile").set("Authorization", `Bearer ${token}`);
    expect(profile.status).toBe(200);
    expect(profile.body.result).toMatchObject({ shopName: "Journey Mart", gstNumber: GST, applicationStatus: "approved" });
    expect(profile.body.result.location.coordinates).toEqual([78.5685, 25.4484]);

    // after approval the admin still sees what the seller gave when he registered (Active Sellers)
    const active = await request(app).get("/api/admin/sellers/active").set("Authorization", admin);
    const row = active.body.result.items.find((i) => i.shopName === "Journey Mart");
    expect(row.gstNumber).toBe(GST);
    expect(row.businessProofType).toBe("trade_license");
    expect(row.documentFiles.map((d) => d.label).sort()).toEqual(["Aadhaar (back)", "Aadhaar (front)", "Business Proof: Trade License", "PAN Card", "Seller Photo", "Shop Photo"]);
    expect(row.documentFiles.every((d) => d.isViewable && d.url.startsWith("https://cdn.test/"))).toBe(true);
    expect(row.documents).toBeUndefined(); // only the links the admin screen needs, not the raw record
    expect(Object.keys(profile.body.result.documents).sort()).toEqual(["aadhaarBack", "aadhaarFront", "businessProof", "panCard", "sellerPhoto", "shopPhoto"]);
  });

  it("an application the admin rejects can not log in and sees the reason", async () => {
    const admin = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
    const who = person();
    expect((await signup({ who })).status).toBe(201);
    const seller = await Seller.findOne({ phone: who.phone }).lean();
    const rej = await request(app).delete(`/api/admin/sellers/reject/${seller._id}`).set("Authorization", admin).send({ reason: "Aadhaar photo is not clear" });
    expect(rej.status).toBe(200);
    const login = await request(app).post("/api/seller/login").send({ emailOrPhone: who.phone, password: "secret123" });
    expect(login.status).toBe(403);
    expect(login.body.result).toMatchObject({ applicationStatus: "rejected", rejectionReason: "Aadhaar photo is not clear" });
  });

  it("what will you sell: at least one Header must be chosen", async () => {
    const none = await signup({ skip: ["sellingHeaders"] });
    expect(none.status).toBe(400);
    expect(none.body.message).toBe("Please select what you will sell. Choose at least one category.");
    for (const empty of ["[]", "", "  "]) {
      const res = await signup({ fields: { sellingHeaders: empty } });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Please select what you will sell. Choose at least one category.");
    }
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("only real, active, normal Headers can be chosen (not a made-up id, the All tab, an inactive or refurbished Header, or a Main category)", async () => {
    const bad = [
      JSON.stringify(["abc"]),
      JSON.stringify([String(new mongoose.Types.ObjectId())]),
      ids(H.all), ids(H.inactive), ids(H.refurb), ids(H.main),
      ids(H.mobiles, H.inactive), // one good + one bad is refused too
    ];
    for (const sellingHeaders of bad) {
      const res = await signup({ fields: { sellingHeaders } });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Please select what you will sell from the list.");
    }
    expect(await Seller.countDocuments({})).toBe(0);
  });

  it("several Headers can be chosen: saved with their names, repeated ones once, in the order chosen", async () => {
    const who = person();
    const res = await signup({ who, fields: { sellingHeaders: JSON.stringify([String(H.electronics._id), String(H.mobiles._id), String(H.electronics._id)]) } });
    expect(res.status).toBe(201);
    const seller = await Seller.findOne({ phone: who.phone }).lean();
    expect(seller.sellingCategories.map((c) => c.name)).toEqual(["Electronics", "Mobiles"]);
    expect(String(seller.sellingCategories[0].headerId)).toBe(String(H.electronics._id));
    expect(seller.category).toBe("Electronics, Mobiles"); // the same names on one line for the old screens and the search
  });

  it("the ids can also be sent as a comma list", async () => {
    const who = person();
    const res = await signup({ who, fields: { sellingHeaders: `${H.mobiles._id},${H.electronics._id}` } });
    expect(res.status).toBe(201);
    expect((await Seller.findOne({ phone: who.phone }).lean()).sellingCategories).toHaveLength(2);
  });

  it("the signup page gets the list of Headers to choose from (no login): active normal Headers, in the admin's order", async () => {
    const res = await request(app).get("/api/seller/signup-categories");
    expect(res.status).toBe(200);
    expect(res.body.result.categories.map((c) => c.name)).toEqual(["Electronics", "Mobiles"]);
    expect(Object.keys(res.body.result.categories[0]).sort()).toEqual(["id", "name"]); // nothing else is given out
    await Category.create({ name: "Fashion", slug: "fashion", type: "header", sortOrder: 3 });
    const again = await request(app).get("/api/seller/signup-categories");
    expect(again.body.result.categories.map((c) => c.name)).toEqual(["Electronics", "Mobiles", "Fashion"]); // a new Header appears by itself
  });

  it("the admin can filter the sellers by what they sell (several Headers, old sellers too)", async () => {
    const admin = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
    const a = person();
    const b = person();
    expect((await signup({ who: a, fields: { shopName: "Both Mart", sellingHeaders: ids(H.mobiles, H.electronics) } })).status).toBe(201);
    expect((await signup({ who: b, gst: GST2, fields: { shopName: "Phone Only", sellingHeaders: ids(H.mobiles) } })).status).toBe(201);
    // an old seller from before this rule: only the single text, and approved
    await Seller.create({ name: "Old", email: `old${Date.now()}@example.com`, phone: `9700${String(Date.now()).slice(-6)}`, password: "secret123", shopName: "Old Grocery", category: "Grocery", isVerified: true, isActive: true, applicationStatus: "approved" });
    await Seller.updateMany({ shopName: { $in: ["Both Mart", "Phone Only"] } }, { $set: { isVerified: true, isActive: true, applicationStatus: "approved" } });

    const names = async (category) => {
      const r = await request(app).get(`/api/admin/sellers/active?category=${encodeURIComponent(category)}`).set("Authorization", admin);
      expect(r.status).toBe(200);
      return r.body.result.items.map((i) => i.shopName).sort();
    };
    expect(await names("Mobiles")).toEqual(["Both Mart", "Phone Only"]);
    expect(await names("electronics")).toEqual(["Both Mart"]); // capital letters do not matter
    expect(await names("Grocery")).toEqual(["Old Grocery"]);
    expect(await names("Fashion")).toEqual([]);
    const all = await request(app).get("/api/admin/sellers/active").set("Authorization", admin);
    expect(all.body.result.filters.categories).toEqual(["Electronics", "Grocery", "Mobiles"]); // one entry per category, not one per seller combination
    const row = all.body.result.items.find((i) => i.shopName === "Both Mart");
    expect(row.sells).toEqual(["Mobiles", "Electronics"]);
    // the map page filter works the same
    const loc = await request(app).get("/api/admin/sellers/locations?category=Electronics").set("Authorization", admin);
    expect(loc.status).toBe(200);
    expect(loc.body.result.items.map((i) => i.shopName)).toEqual(["Both Mart"]);
  });

  it("Active Sellers: what the seller chose at signup next to what he really has on sale", async () => {
    const admin = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
    const fashion = await Category.create({ name: "Fashion", slug: "fashion", type: "header", sortOrder: 3 });
    const a = person();
    expect((await signup({ who: a, fields: { shopName: "Mixed Mart", sellingHeaders: ids(H.mobiles, H.electronics) } })).status).toBe(201);
    const seller = await Seller.findOne({ phone: a.phone });
    await Seller.updateOne({ _id: seller._id }, { $set: { isVerified: true, isActive: true, applicationStatus: "approved" } });
    // 3 live phones, 1 draft phone (not counted), 2 live fashion items (he did not choose Fashion)
    const prod = (headerId, status, n) => ({ name: `P${n}`, slug: `p${n}`, sku: `SKU-${n}`, sellerId: seller._id, headerId, status, createdAt: new Date() });
    await mongoose.connection.collection("products").insertMany([
      prod(H.mobiles._id, "active", 1), prod(H.mobiles._id, "active", 2), prod(H.mobiles._id, "active", 3), prod(H.mobiles._id, "draft", 4),
      prod(fashion._id, "active", 5), prod(fashion._id, "active", 6),
    ]);

    const r = await request(app).get("/api/admin/sellers/active").set("Authorization", admin);
    expect(r.status).toBe(200);
    const row = r.body.result.items.find((i) => i.shopName === "Mixed Mart");
    expect(row.sellsDetail).toEqual([{ name: "Mobiles", productCount: 3 }, { name: "Electronics", productCount: 0 }]);
    expect(row.sellsExtra).toEqual([{ name: "Fashion", productCount: 2 }]);
  });

  it("an email that is already registered is still refused first", async () => {
    const who = person();
    expect((await signup({ who })).status).toBe(201);
    const res = await signup({ who, gst: GST2 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/already exists/i);
  });

  it("the admin sees the GST number and every new document; the application is not 'missing info'", async () => {
    const who = person();
    await signup({ who, files: { gstCertificate: [small(), PDF] } });
    const seller = await Seller.findOne({ phone: who.phone }).lean();
    const app1 = formatSellerApplication(seller);
    expect(app1.gstNumber).toBe(GST);
    expect(app1.missingInfo).toBe(false);
    expect(app1.businessProofType).toBe("trade_license");
    expect(app1.documentFiles.find((d) => d.key === "businessProof").label).toBe("Business Proof: Trade License");
    expect(app1.documents).toEqual(expect.arrayContaining(["Business Proof", "PAN Card", "Aadhaar (front)", "Aadhaar (back)", "Shop Photo", "GST Certificate"]));
    expect(app1.documentFiles.every((d) => d.isViewable)).toBe(true);
    // an old style application (before these rules) is flagged for the admin
    const old = formatSellerApplication({ _id: "x", address: "a", documents: { tradeLicense: "https://x/y.pdf", gstCertificate: "https://x/g.pdf", idProof: "https://x/i.pdf" } });
    expect(old.missingInfo).toBe(true);
  });
});

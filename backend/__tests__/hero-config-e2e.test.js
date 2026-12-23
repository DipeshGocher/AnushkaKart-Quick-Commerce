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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "hero-config-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("Hero & Page Banners - what the admin saves is what the app gets", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  const adminTok = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  let header, dairy, snacks;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `hero_cfg_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    header = await Category.create({ name: "Grocery", slug: "grocery", type: "header" });
    dairy = await Category.create({ name: "Dairy", slug: "dairy", type: "category", parentId: header._id });
    snacks = await Category.create({ name: "Snacks", slug: "snacks", type: "category", parentId: header._id });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const put = (body) => request(app).put("/api/admin/experience/hero").set("Authorization", adminTok).send(body);
  const publicHome = async () => (await request(app).get("/api/experience/hero?pageType=home")).body.result;

  it("welcome box: background, text colour, Hide and the ticked categories all come back as saved", async () => {
    const res = await put({
      pageType: "home",
      banners: { items: [] },
      greetingSection: { enabled: true, title: "Hi {name}", titleColor: "#ffffff", bgColor: "#112233", categoryIds: [String(dairy._id), String(snacks._id)] },
    });
    expect(res.status).toBe(200);
    let g = (await publicHome()).greetingSection;
    expect(g.bgColor).toBe("#112233");
    expect(g.titleColor).toBe("#ffffff");
    expect(g.enabled).toBe(true);
    expect(g.categoryIds.map((c) => String(c._id)).sort()).toEqual([String(dairy._id), String(snacks._id)].sort());

    // untick Snacks, hide the box, gradient background
    await put({
      pageType: "home",
      banners: { items: [] },
      greetingSection: { enabled: false, title: "Hi", bgColor: "linear-gradient(135deg, #ffe078 0%, #fff2bc 100%)", categoryIds: [String(dairy._id)] },
    });
    g = (await publicHome()).greetingSection;
    expect(g.enabled).toBe(false);
    expect(g.bgColor).toContain("linear-gradient");
    expect(g.categoryIds.map((c) => String(c._id))).toEqual([String(dairy._id)]);
  });

  it("an empty background falls back to the default instead of saving an empty colour", async () => {
    await put({ pageType: "home", banners: { items: [] }, greetingSection: { enabled: true, title: "x", bgColor: "   ", categoryIds: [] } });
    expect((await publicHome()).greetingSection.bgColor).toContain("linear-gradient");
  });

  it("banners and section banners keep their Show / Hide choice", async () => {
    await put({
      pageType: "home",
      banners: { items: [{ imageUrl: "https://img.test/1.jpg", status: "active" }, { imageUrl: "https://img.test/2.jpg", status: "inactive" }, { imageUrl: "https://img.test/3.jpg" }] },
      categorySectionBanners: [
        { headerId: String(header._id), headerName: "Grocery", banners: [{ imageUrl: "https://img.test/s.jpg", status: "inactive" }] },
      ],
    });
    const home = await publicHome();
    expect(home.banners.items.map((b) => b.status)).toEqual(["active", "inactive", "active"]);
    expect(home.categorySectionBanners[0].banners[0].status).toBe("inactive");
  });

  it("Deals of the Day: the products come with their live stock (not sold out when they have stock, sold out when they do not)", async () => {
    const mk = (name, extra) => Product.collection.insertOne({ name, slug: name.toLowerCase().replace(/ /g, "-"), price: 100, status: "active", approvalStatus: "approved", isDeleted: false, ...extra });
    const a = (await mk("Plain In Stock", { stock: 7 })).insertedId;
    const b = (await mk("Plain Empty", { stock: 0 })).insertedId;
    const v = (await mk("Phone With Variants", { stock: 0, variants: [{ name: "A", sku: "A1", price: 100, stock: 0 }, { name: "B", sku: "B1", price: 100, stock: 4 }] })).insertedId;
    await put({ pageType: "home", banners: { items: [] }, topDealsProductIds: [String(a), String(b), String(v)] });
    const stockOf = async () => Object.fromEntries((await publicHome()).topDealsProductIds.map((p) => [p.name, { stock: p.stock, variants: (p.variants || []).map((x) => x.stock) }]));
    let got = await stockOf();
    expect(got["Plain In Stock"].stock).toBe(7);
    expect(got["Plain Empty"].stock).toBe(0);
    expect(got["Phone With Variants"].variants).toEqual([0, 4]);
    // the seller adds stock: the page (which is cached) shows it at once
    await Product.collection.updateOne({ _id: b }, { $set: { stock: 3 } });
    got = await stockOf();
    expect(got["Plain Empty"].stock).toBe(3);
  });

  it("a product that is deleted / archived / switched off, or edited, changes on the (cached) Home page at once - Deals of the Day and Weekly Deals", async () => {
    const mk = (name, extra = {}) => Product.collection.insertOne({ name, slug: name.toLowerCase().replace(/ /g, "-"), price: 100, stock: 5, status: "active", approvalStatus: "approved", isDeleted: false, ...extra });
    const keep = (await mk("Keep Me")).insertedId;
    const hardGone = (await mk("Hard Deleted")).insertedId;
    const archived = (await mk("Archived")).insertedId;
    const off = (await mk("Switched Off")).insertedId;
    await put({
      pageType: "home", banners: { items: [] },
      topDealsProductIds: [keep, hardGone, archived, off].map(String),
      curatedDeals: { enabled: true, title: "Weekly Deals", items: [
        { title: "Keep card", offerText: "10% Off", imageUrl: "https://x/k.png", linkValue: `/product/${keep}` },
        { title: "Deleted card", offerText: "12% Off", imageUrl: "https://x/d.png", linkValue: `/product/${hardGone}` },
        { title: "Archived card", offerText: "5% Off", imageUrl: "https://x/a.png", linkValue: `/product/${archived}` },
        { title: "Dairy card", offerText: "7% Off", imageUrl: "https://x/dairy.png", categoryId: String(dairy._id) },
        { title: "Snacks card", offerText: "8% Off", imageUrl: "https://x/s.png", categoryId: String(snacks._id) },
      ] },
    });
    // the page is read once, so it is cached
    let home = await publicHome();
    expect(home.topDealsProductIds.map((p) => p.name).sort()).toEqual(["Archived", "Hard Deleted", "Keep Me", "Switched Off"]);
    expect(home.curatedDeals.items.length).toBe(5);

    // seller / admin: delete one for good, archive one (it has past orders), switch one off, delete a category
    await Product.collection.deleteOne({ _id: hardGone });
    await Product.collection.updateOne({ _id: archived }, { $set: { isDeleted: true, status: "inactive", stock: 0 } });
    await Product.collection.updateOne({ _id: off }, { $set: { status: "inactive" } });
    await Category.deleteOne({ _id: snacks._id });

    home = await publicHome();
    expect(home.topDealsProductIds.map((p) => p.name)).toEqual(["Keep Me"]);
    expect(home.curatedDeals.items.map((i) => i.title).sort()).toEqual(["Dairy card", "Keep card"]);

    // an edit (name / price) shows at once too
    await Product.collection.updateOne({ _id: keep }, { $set: { name: "Keep Me v2", price: 250 } });
    home = await publicHome();
    expect(home.topDealsProductIds[0]).toMatchObject({ name: "Keep Me v2", price: 250 });

    // a category switched off drops its card; back on it returns
    await Category.updateOne({ _id: dairy._id }, { $set: { status: "inactive" } });
    expect((await publicHome()).curatedDeals.items.map((i) => i.title)).toEqual(["Keep card"]);
    await Category.updateOne({ _id: dairy._id }, { $set: { status: "active" } });
    expect((await publicHome()).curatedDeals.items.map((i) => i.title).sort()).toEqual(["Dairy card", "Keep card"]);
  });

  it("brand logos strip: shown with a default colour, the admin can change the colour and hide it", async () => {
    // nothing saved yet -> shown, default colour
    expect((await publicHome()).brandMarquee).toEqual({ enabled: true, bgColor: "#F1F5F9" });
    await put({ pageType: "home", banners: { items: [] }, brandMarquee: { enabled: true, bgColor: "#112233" } });
    expect((await publicHome()).brandMarquee).toEqual({ enabled: true, bgColor: "#112233" });
    // saving something else (the deals) keeps the strip as it is
    await put({ pageType: "home", topDealsTitle: "Deals" });
    expect((await publicHome()).brandMarquee).toEqual({ enabled: true, bgColor: "#112233" });
    // a colour that is not #hex falls back to the default instead of saving rubbish
    await put({ pageType: "home", brandMarquee: { enabled: true, bgColor: "red; background:url(x)" } });
    expect((await publicHome()).brandMarquee.bgColor).toBe("#F1F5F9");
    await put({ pageType: "home", brandMarquee: { enabled: false, bgColor: "#abcdef" } });
    expect((await publicHome()).brandMarquee).toEqual({ enabled: false, bgColor: "#abcdef" });
  });

  it("only an admin can change it", async () => {
    const res = await request(app).put("/api/admin/experience/hero").send({ pageType: "home", banners: { items: [] } });
    expect([401, 403]).toContain(res.status);
  });
});

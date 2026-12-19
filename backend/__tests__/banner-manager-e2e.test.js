import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Category from "../app/models/category.js";
import HeroConfig from "../app/models/heroConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "banner-manager-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/**
 * REAL MongoDB test (throw-away local mongod only) for the Banner Manager: several ordered banners per page, a link on each,
 * Show / Hide, and saving banners never wipes the other settings of the same page.
 */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("Banner Manager - real DB", () => {
  let app;
  let headerId;
  const adminAuth = () => `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const img = (n) => `https://res.cloudinary.com/x/image/upload/v1/banners/${n}.jpg`;
  const putHero = (body) => request(app).put("/api/admin/experience/hero").set("Authorization", adminAuth()).send(body);
  const publicHero = (q) => request(app).get("/api/experience/hero").query(q);

  beforeAll(async () => {
    app = express();
    app.use(express.json({ limit: "2mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `banner_manager_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
    const header = await Category.create({ name: "Electronics", slug: "electronics", type: "header", status: "active" });
    headerId = String(header._id);
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
  });

  test("home: several banners keep their order, link and hidden flag; the public page returns them as saved", async () => {
    const items = [
      { imageUrl: img("a"), buttonLink: "/offers", status: "active" },
      { imageUrl: img("b"), buttonLink: "/product/65f000000000000000000001", status: "inactive" },
      { imageUrl: img("c"), linkType: "header", linkValue: headerId, status: "active" },
    ];
    const put = await putHero({ pageType: "home", banners: { items } });
    expect(put.status).toBe(200);
    const pub = await publicHero({ pageType: "home" });
    expect(pub.status).toBe(200);
    const got = (pub.body.result || pub.body).banners.items;
    expect(got.map((b) => b.imageUrl)).toEqual([img("a"), img("b"), img("c")]);
    expect(got[0].buttonLink).toBe("/offers");
    expect(got[1].status).toBe("inactive");
    expect(got[2].linkType).toBe("header");

    // reorder: move the last one first
    await putHero({ pageType: "home", banners: { items: [items[2], items[0], items[1]] } });
    const again = (await publicHero({ pageType: "home" })).body;
    expect((again.result || again).banners.items.map((b) => b.imageUrl)).toEqual([img("c"), img("a"), img("b")]);
  });

  test("a category page now takes several banners (it used to keep only the first)", async () => {
    const items = [{ imageUrl: img("h1"), buttonLink: "/offers" }, { imageUrl: img("h2") }, { imageUrl: img("h3") }];
    const put = await putHero({ pageType: "header", headerId, banners: { items } });
    expect(put.status).toBe(200);
    const pub = (await publicHero({ pageType: "header", headerId })).body;
    expect((pub.result || pub).banners.items.map((b) => b.imageUrl)).toEqual([img("h1"), img("h2"), img("h3")]);
  });

  test("saving banners alone does not wipe the category tiles; saving tiles alone does not wipe the banners", async () => {
    const catIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    await HeroConfig.updateOne({ pageType: "home" }, { $set: { categoryIds: catIds } });
    await putHero({ pageType: "home", banners: { items: [{ imageUrl: img("only") }] } });
    let doc = await HeroConfig.findOne({ pageType: "home" }).lean();
    expect(doc.categoryIds.map(String)).toEqual(catIds.map(String));
    expect(doc.banners.items).toHaveLength(1);

    // the Page Content editor sends no banners any more: the banner list must stay
    await putHero({ pageType: "home", categoryIds: [String(catIds[0])] });
    doc = await HeroConfig.findOne({ pageType: "home" }).lean();
    expect(doc.banners.items.map((b) => b.imageUrl)).toEqual([img("only")]);
    expect(doc.categoryIds.map(String)).toEqual([String(catIds[0])]);
  });

  test("strip + order banners: Show / Hide is stored, and hiding one strip keeps the other category's strip", async () => {
    const strips = [
      { image: img("s-all"), headerCategoryId: "all", buttonLink: "/offers", status: "active" },
      { image: img("s-el"), headerCategoryId: headerId, buttonLink: "/category/electronics", status: "inactive" },
    ];
    const put = await request(app).put("/api/settings").set("Authorization", adminAuth()).send({ categoriesBanner: { isVisible: true, banners: strips }, orderStatusBanner: { isVisible: true, banners: [{ image: img("o1"), link: "/offers", status: "inactive" }, { image: img("o2"), link: "", status: "active" }] } });
    expect(put.status).toBe(200);
    const body = (await request(app).get("/api/settings")).body;
    const cfg = body.result || body;
    expect(cfg.categoriesBanner.banners.map((b) => [b.headerCategoryId, b.status])).toEqual([["all", "active"], [headerId, "inactive"]]);
    expect(cfg.orderStatusBanner.banners.map((b) => [b.image, b.status])).toEqual([[img("o1"), "inactive"], [img("o2"), "active"]]);
  });

  test("category sections (Home): own picture keeps its link, a hidden built-in picture is remembered, the Page Content save keeps them", async () => {
    const other = await Category.create({ name: "Fashion", slug: "fashion", type: "header", status: "active" });
    const sections = [
      { headerId, headerName: "Electronics", banners: [{ imageUrl: img("sec-el"), title: "Electronics", linkType: "none", linkValue: "", buttonLink: "/offers", status: "active" }] },
      { headerId: String(other._id), headerName: "Fashion", banners: [{ imageUrl: "default", title: "Fashion", linkType: "header", linkValue: String(other._id), buttonLink: "", status: "inactive" }] },
    ];
    const put = await putHero({ pageType: "home", categorySectionBanners: sections });
    expect(put.status).toBe(200);
    let got = (await publicHero({ pageType: "home" })).body;
    got = (got.result || got).categorySectionBanners;
    expect(got).toHaveLength(2);
    expect(got[0].banners[0]).toMatchObject({ imageUrl: img("sec-el"), buttonLink: "/offers", status: "active" });
    expect(got[1].banners[0]).toMatchObject({ imageUrl: "default", status: "inactive" });

    // the Page Content editor no longer sends section banners: they must stay
    await putHero({ pageType: "home", categoryIds: [] });
    const doc = await HeroConfig.findOne({ pageType: "home" }).lean();
    expect(doc.categorySectionBanners).toHaveLength(2);
  });

  test("category sections: one section keeps several pictures in order (up to 6) so customers can scroll them", async () => {
    const pics = Array.from({ length: 8 }, (_, i) => ({ imageUrl: img(`multi-${i}`), buttonLink: i === 1 ? "/offers" : "", linkType: "none", status: i === 2 ? "inactive" : "active" }));
    const put = await putHero({ pageType: "home", categorySectionBanners: [{ headerId, headerName: "Electronics", banners: pics }] });
    expect(put.status).toBe(200);
    let got = (await publicHero({ pageType: "home" })).body;
    got = (got.result || got).categorySectionBanners[0].banners;
    expect(got.map((b) => b.imageUrl)).toEqual(pics.slice(0, 6).map((b) => b.imageUrl));
    expect(got[1].buttonLink).toBe("/offers");
    expect(got[2].status).toBe("inactive");
  });
});

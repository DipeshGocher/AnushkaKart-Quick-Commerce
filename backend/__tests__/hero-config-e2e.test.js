import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Category from "../app/models/category.js";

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

  it("only an admin can change it", async () => {
    const res = await request(app).put("/api/admin/experience/hero").send({ pageType: "home", banners: { items: [] } });
    expect([401, 403]).toContain(res.status);
  });
});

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
process.env.JWT_SECRET = process.env.JWT_SECRET || "badge-test-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("promise badges of a category: a symbol and a heading only (no small text) - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  const admin = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `badges_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const create = (badges, name = "Grocery") =>
    request(app).post("/api/categories").set("Authorization", admin)
      .field("name", name).field("slug", name.toLowerCase()).field("type", "header").field("trustBadges", JSON.stringify(badges));
  const saved = async (name = "Grocery") => (await Category.findOne({ name }).lean()).trustBadges;

  it("adding a category: only the symbol and the heading are saved, a small text sent by an old form is dropped", async () => {
    const res = await create([
      { icon: "cod", title: "Cash on Delivery", subtitle: "PAY AT DOORSTEP" },
      { icon: "return", title: "7-Day Return" },
    ]);
    expect(res.status).toBe(201);
    const badges = await saved();
    expect(badges.map((b) => [b.icon, b.title])).toEqual([["cod", "Cash on Delivery"], ["return", "7-Day Return"]]);
    expect(badges.some((b) => "subtitle" in b)).toBe(false);
  });

  it("editing a category: an old badge that had a small text loses it when saved again", async () => {
    const header = await Category.collection.insertOne({
      name: "Fashion", slug: "fashion", type: "header", status: "active",
      trustBadges: [{ icon: "quality", title: "100% Original", subtitle: "QUALITY GUARANTEE" }],
    });
    const res = await request(app).put(`/api/categories/${header.insertedId}`).set("Authorization", admin)
      .field("trustBadges", JSON.stringify([{ icon: "quality", title: "100% Original", subtitle: "QUALITY GUARANTEE" }, { icon: "ban", title: "Non-Returnable", subtitle: "" }]));
    expect(res.status).toBe(200);
    const badges = await saved("Fashion");
    expect(badges.map((b) => [b.icon, b.title])).toEqual([["quality", "100% Original"], ["ban", "Non-Returnable"]]);
    expect(badges.some((b) => "subtitle" in b)).toBe(false);
  });

  it("the rules that were already there still hold: at most 3 badges, a badge with no heading of its own gets the name of its symbol", async () => {
    const res = await create([
      { icon: "return", title: "One" }, { icon: "cod", title: "" }, { icon: "warranty", title: "Three" },
      { icon: "quality", title: "Four" }, { icon: "ban", title: "Five" },
    ], "Mobiles");
    expect(res.status).toBe(201);
    // the first three are looked at; the one without a heading carries the name of its symbol (Cash on Delivery)
    expect((await saved("Mobiles")).map((b) => b.title)).toEqual(["One", "Cash on Delivery", "Three"]);
  });
});

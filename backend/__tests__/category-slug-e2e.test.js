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
process.env.JWT_SECRET = process.env.JWT_SECRET || "slug-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));
const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

const RUN = process.env.RUN_E2E_TESTS === "true" && !!process.env.MONGO_URI_E2E;
const d = RUN ? describe : describe.skip;

d("same category name under two headers", () => {
  let app;
  const adminTok = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const make = (body) => request(app).post("/api/admin/categories").set("Authorization", adminTok).send(body);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E);
    await Category.deleteMany({});
    app = express();
    app.use(express.json());
    setupRoutes(app);
  });
  afterAll(async () => {
    await Category.deleteMany({});
    await mongoose.disconnect();
  });

  it("New / Refurbished under Mobile and under Laptop both save", async () => {
    const mob = (await make({ name: "Mobile", slug: "mobile", type: "header" })).body.result;
    const lap = (await make({ name: "Laptop", slug: "laptop", type: "header" })).body.result;
    expect(mob.slug).toBe("mobile");

    const a = await make({ name: "New", slug: "new", type: "category", parentId: mob._id });
    const b = await make({ name: "Refurbished", slug: "refurbished", type: "category", parentId: mob._id });
    const c = await make({ name: "New", slug: "new", type: "category", parentId: lap._id });
    const e = await make({ name: "Refurbished", slug: "refurbished", type: "category", parentId: lap._id });
    for (const r of [a, b, c, e]) expect(r.status).toBe(201);
    expect(a.body.result.slug).toBe("new");
    expect(c.body.result.slug).toBe("new-laptop");
    expect(e.body.result.slug).toBe("refurbished-laptop");
  });

  it("a third clash gets a number; the same header twice also saves", async () => {
    const lap = await Category.findOne({ slug: "laptop" }).lean();
    const again = await make({ name: "New", slug: "new", type: "category", parentId: lap._id });
    expect(again.status).toBe(201);
    expect(again.body.result.slug).toBe("new-2");
  });

  it("editing keeps its own link, and a clash on edit is fixed too", async () => {
    const own = await Category.findOne({ slug: "new-laptop" }).lean();
    const same = await request(app).put(`/api/admin/categories/${own._id}`).set("Authorization", adminTok).send({ slug: "new-laptop" });
    expect(same.status).toBe(200);
    expect(same.body.result.slug).toBe("new-laptop");
    const clash = await request(app).put(`/api/admin/categories/${own._id}`).set("Authorization", adminTok).send({ slug: "new" });
    expect(clash.status).toBe(200);
    expect(clash.body.result.slug).toBe("new-laptop");
  });

  it("a second 'all' header is still refused", async () => {
    expect((await make({ name: "All", slug: "all", type: "header" })).status).toBe(201);
    const second = await make({ name: "All", slug: "all", type: "header" });
    expect(second.status).toBe(400);
  });
});

import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import ExcelJS from "exceljs";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Category from "../app/models/category.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "bulk-category-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

(RUN ? describe : describe.skip)("admin bulk category upload - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  const tok = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const admin = tok(new mongoose.Types.ObjectId(), "admin");
  const BASE = "/api/admin/categories/bulk";

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `bulk_cat_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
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

  /** A real template, filled the way an admin would: rows under the grey examples. */
  const fileWith = async (lines) => {
    const res = await request(app).get(`${BASE}/template`).set("Authorization", admin).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const ws = wb.getWorksheet("Categories");
    lines.forEach((r, i) => r.forEach((v, c) => { if (v) ws.getRow(i + 4).getCell(c + 1).value = v; }));
    return Buffer.from(await wb.xlsx.writeBuffer());
  };
  const send = (url, buf, name = "categories.xlsx", who = admin) =>
    request(app).post(`${BASE}/${url}`).set("Authorization", who).attach("file", buf, { filename: name, contentType: XLSX });

  const LINES = [
    ["Mobile", "Apple", "iPhone 16"],
    ["Mobile", "Apple", "iPhone 15"],
    ["Mobile", "Samsung", null],
    ["Grocery", null, null],
  ];

  test("the template downloads as an Excel file with the examples", async () => {
    const res = await request(app).get(`${BASE}/template`).set("Authorization", admin).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/spreadsheetml/);
    expect(res.headers["content-disposition"]).toMatch(/category-upload-template\.xlsx/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    const ws = wb.getWorksheet("Categories");
    expect(ws.getRow(1).getCell(1).value).toBe("Header Category *");
    expect(String(ws.getRow(2).getCell(1).value)).toMatch(/^Example:/);
  });

  test("preview shows what will be created and saves NOTHING", async () => {
    const res = await send("preview", await fileWith(LINES));
    expect(res.status).toBe(200);
    expect(res.body.result.summary).toMatchObject({ rows: 4, newHeaders: 2, newMain: 2, newSub: 2, errors: 0 });
    expect(await Category.countDocuments({})).toBe(0);
  });

  test("save creates the whole tree: header > main > sub, all linked and active", async () => {
    const res = await send("commit", await fileWith(LINES));
    expect(res.status).toBe(200);
    expect(res.body.result.summary).toMatchObject({ created: 6, failed: 0, errors: 0 });
    expect(res.body.result.rows.every((r) => r.status === "created")).toBe(true);

    const mobile = await Category.findOne({ name: "Mobile" }).lean();
    const apple = await Category.findOne({ name: "Apple" }).lean();
    const iphone16 = await Category.findOne({ name: "iPhone 16" }).lean();
    const samsung = await Category.findOne({ name: "Samsung" }).lean();
    const grocery = await Category.findOne({ name: "Grocery" }).lean();
    expect(mobile).toMatchObject({ type: "header", parentId: null, slug: "mobile", status: "active", catalogType: "grocery", deliveryMode: "both" });
    expect(apple).toMatchObject({ type: "category", slug: "apple" });
    expect(String(apple.parentId)).toBe(String(mobile._id));
    expect(iphone16).toMatchObject({ type: "subcategory", slug: "iphone-16" });
    expect(String(iphone16.parentId)).toBe(String(apple._id));
    expect(samsung).toMatchObject({ type: "category" });
    expect(String(samsung.parentId)).toBe(String(mobile._id));
    expect(grocery).toMatchObject({ type: "header", parentId: null });
    expect(await Category.countDocuments({ name: "Mobile" })).toBe(1); // the header was made only once
    // commission and fees start at 0 (the admin sets them later)
    expect(mobile.adminCommissionValue).toBe(0);
  });

  test("the tree shows up in the admin tree API (so the screens see it)", async () => {
    await send("commit", await fileWith(LINES));
    const tree = await request(app).get("/api/admin/categories?tree=true&catalogType=grocery").set("Authorization", admin);
    expect(tree.status).toBe(200);
    const headers = tree.body.results || tree.body.result || [];
    const mobile = headers.find((h) => h.name === "Mobile");
    expect(mobile).toBeTruthy();
    expect(mobile.children.map((c) => c.name).sort()).toEqual(["Apple", "Samsung"]);
    expect(mobile.children.find((c) => c.name === "Apple").children.map((s) => s.name).sort()).toEqual(["iPhone 15", "iPhone 16"]);
  });

  test("uploading the same file twice does not make duplicates", async () => {
    const file = await fileWith(LINES);
    await send("commit", file);
    const again = await send("commit", file);
    expect(again.status).toBe(200);
    expect(again.body.result.summary).toMatchObject({ created: 0, failed: 0 });
    expect(again.body.result.rows.map((r) => r.status)).toEqual(["exists", "exists", "exists", "exists"]);
    expect(await Category.countDocuments({})).toBe(6);
  });

  test("a new file adds under what already exists", async () => {
    await send("commit", await fileWith(LINES));
    const res = await send("commit", await fileWith([["mobile", "apple", "iPhone 17"], ["MOBILE", "Nokia", null]]));
    expect(res.body.result.summary.created).toBe(2);
    expect(await Category.countDocuments({ name: /^mobile$/i })).toBe(1);
    const nokia = await Category.findOne({ name: "Nokia" }).lean();
    const mobile = await Category.findOne({ name: "Mobile" }).lean();
    expect(String(nokia.parentId)).toBe(String(mobile._id));
  });

  test("wrong rows are skipped and explained, the rest is saved (the upload does not fail)", async () => {
    const res = await send("commit", await fileWith([
      ["Mobile", "Apple", null],
      [null, "Orphan", null],
      ["Laptop", null, "NoMain"],
      ["Grocery", "Fruits", "Apples"],
    ]));
    expect(res.status).toBe(200);
    const rows = res.body.result.rows;
    expect(rows.map((r) => r.status)).toEqual(["created", "error", "error", "created"]);
    expect(rows[1].message).toMatch(/Header Category is empty/);
    expect(rows[2].message).toMatch(/Main Category is empty/);
    expect(res.body.result.summary).toMatchObject({ created: 5, errors: 2 });
    expect(await Category.countDocuments({ name: "Laptop" })).toBe(0);
    expect(await Category.countDocuments({ name: "Orphan" })).toBe(0);
    expect(await Category.countDocuments({ name: "Apples" })).toBe(1);
  });

  test("page links never collide with existing categories", async () => {
    await Category.create({ name: "Apple Fruits", slug: "apple", type: "header" });
    const res = await send("commit", await fileWith([["Mobile", "Apple", null]]));
    expect(res.body.result.summary.created).toBe(2);
    const apple = await Category.findOne({ name: "Apple", type: "category" }).lean();
    expect(apple.slug).toBe("apple-mobile");
  });

  test("two uploads at the same moment: one waits (no double saving)", async () => {
    const file = await fileWith(LINES);
    const [a, b] = await Promise.all([send("commit", file), send("commit", file)]);
    const codes = [a.status, b.status].sort();
    // either both ran one after the other (200,200) or one was told to wait (409): never a duplicate
    expect(codes[0]).toBe(200);
    expect([200, 409]).toContain(codes[1]);
    expect(await Category.countDocuments({})).toBe(6);
  });

  test("bad files are refused with a clear message", async () => {
    expect((await send("preview", Buffer.from("hello"), "categories.xlsx")).body.message).toMatch(/not a valid \.xlsx/);
    expect((await send("preview", Buffer.from("PK\u0003\u0004 not really"), "categories.xlsx")).status).toBe(400);
    expect((await send("preview", await fileWith(LINES), "categories.csv")).body.message).toMatch(/\.xlsx/);
    const none = await request(app).post(`${BASE}/preview`).set("Authorization", admin);
    expect(none.status).toBe(400);
    expect(none.body.message).toMatch(/choose the Excel file/);
    const empty = await send("preview", await fileWith([]));
    expect(empty.status).toBe(400);
    expect(empty.body.message).toMatch(/No category rows/);
    expect(await Category.countDocuments({})).toBe(0);
  });

  test("only an admin can use it (seller, customer, rider and no login are refused)", async () => {
    const file = await fileWith(LINES);
    for (const role of ["seller", "user", "delivery"]) {
      const who = tok(new mongoose.Types.ObjectId(), role);
      expect([401, 403]).toContain((await request(app).get(`${BASE}/template`).set("Authorization", who)).status);
      expect([401, 403]).toContain((await send("commit", file, "c.xlsx", who)).status);
    }
    expect((await request(app).get(`${BASE}/template`)).status).toBe(401);
    expect((await request(app).post(`${BASE}/commit`)).status).toBe(401);
    expect(await Category.countDocuments({})).toBe(0);
  });
});

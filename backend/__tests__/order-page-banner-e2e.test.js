import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Order from "../app/models/order.js";
import Setting from "../app/models/setting.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "order-banner-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/**
 * REAL MongoDB test (throw-away local mongod only): the admin's Order Page Banner is saved and shows in the public
 * settings the customer app reads, and a cancelled order keeps the time it was cancelled.
 */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("Order page banner + cancelledAt - real DB", () => {
  let app;
  const adminAuth = () => `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;

  beforeAll(async () => {
    app = express();
    app.use(express.json({ limit: "2mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `order_banner_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
  });

  test("admin saves banners and the public settings return them", async () => {
    const banners = [
      { image: "https://res.cloudinary.com/x/image/upload/v1/a.jpg", link: "/offers" },
      { image: "https://res.cloudinary.com/x/image/upload/v1/b.jpg", link: "" },
    ];
    const put = await request(app).put("/api/settings").set("Authorization", adminAuth()).send({ orderStatusBanner: { isVisible: true, banners } });
    expect(put.status).toBe(200);

    const pub = await request(app).get("/api/settings");
    expect(pub.status).toBe(200);
    const cfg = (pub.body.result || pub.body).orderStatusBanner;
    expect(cfg.isVisible).toBe(true);
    expect(cfg.banners.map((b) => [b.image, b.link])).toEqual(banners.map((b) => [b.image, b.link]));

    // hide it again, and take one banner away
    const put2 = await request(app).put("/api/settings").set("Authorization", adminAuth()).send({ orderStatusBanner: { isVisible: false, banners: [banners[0]] } });
    expect(put2.status).toBe(200);
    const pub2 = (await request(app).get("/api/settings")).body;
    const cfg2 = (pub2.result || pub2).orderStatusBanner;
    expect(cfg2.isVisible).toBe(false);
    expect(cfg2.banners).toHaveLength(1);
  });

  test("a stranger cannot change the banner", async () => {
    const res = await request(app).put("/api/settings").send({ orderStatusBanner: { isVisible: true, banners: [] } });
    expect([401, 403]).toContain(res.status);
  });

  test("the upload route accepts the orderbanner type (and still rejects unknown types)", async () => {
    const bad = await request(app).post("/api/settings/upload?type=nonsense").set("Authorization", adminAuth()).send({ url: "https://example.com/a.jpg" });
    expect(bad.status).toBe(400);
    const ok = await request(app).post("/api/settings/upload?type=orderbanner").set("Authorization", adminAuth()).send({ url: "https://example.com/a.jpg" });
    expect(ok.status).toBe(200);
  });

  test("a cancelled order keeps cancelledAt; an old one without it stays null", async () => {
    const base = { customer: new mongoose.Types.ObjectId(), seller: new mongoose.Types.ObjectId(), items: [], pricing: { subtotal: 100, total: 100 } };
    const o = new Order({ ...base, orderId: `ORD-T-${Date.now()}`, status: "pending" });
    await o.save();
    expect(o.cancelledAt).toBeNull();
    o.status = "cancelled";
    await o.save();
    const fresh = await Order.findById(o._id).lean();
    expect(fresh.cancelledAt).toBeInstanceOf(Date);
    const first = fresh.cancelledAt.getTime();
    await Order.findById(o._id).then(async (d) => { d.cancelReason = "x"; await d.save(); });
    expect((await Order.findById(o._id).lean()).cancelledAt.getTime()).toBe(first);
  });
});

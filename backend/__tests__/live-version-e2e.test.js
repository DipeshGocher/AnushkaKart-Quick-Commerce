/**
 * The "something changed" counter the apps poll (services/liveVersion.js).
 * The real-database part runs only with RUN_E2E_TESTS=true and MONGO_URI_E2E (never MONGO_URI).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "@jest/globals";
import express from "express";
import request from "supertest";
import { liveTopicOf, mountLiveVersion, bumpLiveVersion, syncLiveVersion } from "../app/services/liveVersion.js";
import * as cache from "../app/services/cacheService.js";

describe("which counter a save belongs to", () => {
  it.each([
    ["/api/products", "catalog"],
    ["/api/products/65a/visibility", "catalog"],
    ["/api/admin/categories/65a", "catalog"],
    ["/api/admin/categories/product-forms/65a", "catalog"],
    ["/api/admin/brands", "catalog"],
    ["/api/attributes/65a", "catalog"],
    ["/api/products/adjust-stock", "catalog"],
    ["/api/admin/sellers/65a/status", "catalog"],
    ["/api/settings", "content"],
    ["/api/settings/cod-advance", "content"],
    ["/api/admin/experience/reorder", "content"],
    ["/api/admin/coupons/65a", "content"],
    ["/api/admin/sellers/65a/banners", "content"],
    ["/api/orders/admin/65a/status", "activity"],
    ["/api/admin/withdrawals/65a", "activity"],
    ["/api/orders/workflow/65a/otp/verify", "activity"],
    ["/api/orders/workflow/65a/return-otp/verify", "activity"],
  ])("%s -> %s", (url, topic) => {
    expect(liveTopicOf(url)).toBe(topic);
  });

  it.each([
    "/api/notifications/mark-all-read",
    "/api/push/register",
    "/api/media/upload",
    "/api/tickets/65a/reply",
    "/api/admin/categories/bulk/preview",
    "/api/seller/login",
    "/api/admin/sos-alerts/65a/resolve",
    "/api/orders/workflow/65a/otp/request",
    "/api/customer/otp/verify",
  ])("%s changes nothing", (url) => {
    expect(liveTopicOf(url)).toBeNull();
  });
});

const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("live version - real DB", () => {
  let mongoose;
  let app;
  const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));
  const version = async () => (await request(app).get("/api/live/version")).body.result;

  beforeAll(async () => {
    process.env.LIVE_VERSION_CHECK_MS = "0";
    mongoose = (await import("mongoose")).default;
    await mongoose.connect(process.env.MONGO_URI_E2E);
    app = express();
    mountLiveVersion(app);
    const as = (role) => (req, res, next) => {
      if (role) req.user = { id: "u1", role };
      next();
    };
    const save = (req, res) => res.status(Number(req.query.status || 200)).json({ ok: true });
    for (const role of ["admin", "seller", "customer", "delivery"]) {
      app.post(`/api/products/${role}`, as(role), save);
    }
    app.put("/api/settings", as("admin"), save);
    app.post("/api/orders/accept/:id", as("delivery"), save);
    app.post("/api/delivery/location", as("delivery"), save);
    app.post("/api/products", as(null), save);
  }, 30000);

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    delete process.env.LIVE_VERSION_CHECK_MS;
  });

  it("starts at zero and answers without login", async () => {
    const res = await request(app).get("/api/live/version");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.result).toEqual({ catalog: 0, content: 0, activity: 0 });
  });

  it("goes up when an admin or a seller saves", async () => {
    await request(app).post("/api/products/seller");
    await request(app).post("/api/products/admin");
    await request(app).put("/api/settings");
    await wait();
    expect(await version()).toEqual({ catalog: 2, content: 1, activity: 0 });
  });

  it("does not move for a failed save, a customer, a rider or a visitor", async () => {
    await request(app).post("/api/products/admin?status=400");
    await request(app).post("/api/products/customer");
    await request(app).post("/api/products/delivery");
    await request(app).post("/api/products");
    await wait();
    expect(await version()).toEqual({ catalog: 0, content: 0, activity: 0 });
  });

  it("goes up when a rider moves an order on, not for the location they keep sending", async () => {
    await request(app).post("/api/delivery/location");
    await request(app).post("/api/orders/accept/65a");
    await wait();
    expect(await version()).toEqual({ catalog: 0, content: 0, activity: 1 });
  });

  it("a process drops its memory cache when another process changed the catalog", async () => {
    await syncLiveVersion();
    await cache.set("cache:test:live", { old: true }, 600);
    // what a different process would have written
    const LiveVersion = (await import("../app/models/liveVersion.js")).default;
    await LiveVersion.updateOne({ _id: "app" }, { $inc: { catalog: 1 } }, { upsert: true });
    await request(app).get("/api/live/version");
    expect(await cache.get("cache:test:live")).toBeNull();
  });

  it("orders and payments do not throw the cache away", async () => {
    await syncLiveVersion();
    await cache.set("cache:test:live", { old: true }, 600);
    await bumpLiveVersion("activity");
    await request(app).get("/api/live/version");
    expect(await cache.get("cache:test:live")).toEqual({ old: true });
  });
});

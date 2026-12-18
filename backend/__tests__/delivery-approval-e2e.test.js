import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.USE_REAL_SMS = "false";
process.env.JWT_SECRET = process.env.JWT_SECRET || "delivery-approval-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/**
 * REAL MongoDB test: a delivery partner who registers waits for the admin. No code, no token, no login until the
 * admin approves; a rejected application sees the rejection message. Runs only with RUN_E2E_TESTS=true and
 * MONGO_URI_E2E (a throw-away local mongod; never MONGO_URI).
 */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("Delivery partner approval - real DB", () => {
  let app;
  const PHONE = "9123456780";
  const adminAuth = () => `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const apply = (phone = PHONE) =>
    request(app).post("/api/delivery/send-signup-otp").field("name", "New Rider").field("phone", phone).field("vehicleType", "bike");
  const loginOtp = (phone = PHONE) => request(app).post("/api/delivery/send-login-otp").send({ phone });
  const verify = (otp, phone = PHONE) => request(app).post("/api/delivery/verify-otp").send({ phone, otp });

  beforeAll(async () => {
    app = express();
    app.use(express.json({ limit: "2mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `delivery_approval_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Delivery.deleteMany({});
  });

  test("registering gives no code and no token, and the rider is pending", async () => {
    const res = await apply();
    expect(res.status).toBe(201);
    expect(res.body.result.requiresApproval).toBe(true);
    expect(res.body.result.otp).toBeUndefined();
    expect(res.body.result.token).toBeUndefined();
    const d = await Delivery.findOne({ phone: PHONE });
    expect(d.applicationStatus).toBe("pending");
    expect(d.isVerified).toBe(false);
    expect(d.isOnline).toBe(false);
    expect(d.otp).toBeUndefined();
  });

  test("a pending rider cannot log in: no code is sent, and even a guessed code gives no token", async () => {
    await apply();
    const login = await loginOtp();
    expect(login.status).toBe(403);
    expect(login.body.message).toMatch(/waiting for admin approval/i);
    expect(login.body.result.applicationStatus).toBe("pending");
    // somebody who knows the test code still must not get in
    await Delivery.updateOne({ phone: PHONE }, { otp: "1234", otpExpiry: new Date(Date.now() + 60000) });
    const v = await verify("1234");
    expect(v.status).toBe(403);
    expect(v.body.result?.token).toBeUndefined();
    expect((await Delivery.findOne({ phone: PHONE })).isVerified).toBe(false);
  });

  test("the pending application is in Waiting for Review, not in All Drivers", async () => {
    await apply();
    const pending = await request(app).get("/api/admin/delivery-partners").query({ verified: "false" }).set("Authorization", adminAuth());
    expect(pending.status).toBe(200);
    expect(pending.body.result.items.map((r) => r.phone)).toEqual([PHONE]);
    const all = await request(app).get("/api/admin/delivery-partners").set("Authorization", adminAuth());
    expect(all.body.result.items).toHaveLength(0);
    expect(all.body.result.counts.total).toBe(0);
  });

  test("after the admin approves, the rider logs in with the phone code", async () => {
    await apply();
    const d = await Delivery.findOne({ phone: PHONE });
    const ok = await request(app).patch(`/api/admin/delivery-partners/approve/${d._id}`).set("Authorization", adminAuth());
    expect(ok.status).toBe(200);
    const login = await loginOtp();
    expect(login.status).toBe(200);
    const code = (await Delivery.findOne({ phone: PHONE }).select("+otp")).otp;
    const v = await verify(code);
    expect(v.status).toBe(200);
    expect(typeof v.body.result.token).toBe("string");
    const all = await request(app).get("/api/admin/delivery-partners").set("Authorization", adminAuth());
    expect(all.body.result.items.map((r) => r.phone)).toEqual([PHONE]);
  });

  test("a rejected application sees the rejection message at login, and can apply again", async () => {
    await apply();
    const d = await Delivery.findOne({ phone: PHONE });
    const rej = await request(app).delete(`/api/admin/delivery-partners/reject/${d._id}`).send({ reason: "Blurry documents" }).set("Authorization", adminAuth());
    expect(rej.status).toBe(200);
    const login = await loginOtp();
    expect(login.status).toBe(403);
    expect(login.body.message).toMatch(/rejected your application/i);
    expect(login.body.message).toMatch(/Blurry documents/);
    expect(login.body.result.applicationStatus).toBe("rejected");
    // no longer listed as waiting
    const pending = await request(app).get("/api/admin/delivery-partners").query({ verified: "false" }).set("Authorization", adminAuth());
    expect(pending.body.result.items).toHaveLength(0);
    // sends the form again -> pending again
    const again = await apply();
    expect(again.status).toBe(201);
    expect((await Delivery.findOne({ phone: PHONE })).applicationStatus).toBe("pending");
  });

  test("an approved partner cannot be rejected, and an old rider (no status field) still logs in", async () => {
    const old = await Delivery.collection.insertOne({ name: "Old Rider", phone: "9000000001", isVerified: true, isActive: true, isOnline: false, createdAt: new Date(), updatedAt: new Date() });
    const rej = await request(app).delete(`/api/admin/delivery-partners/reject/${old.insertedId}`).set("Authorization", adminAuth());
    expect(rej.status).toBe(409);
    const login = await loginOtp("9000000001");
    expect(login.status).toBe(200);
    // and applying with an approved phone is refused
    const again = await apply("9000000001");
    expect(again.status).toBe(400);
  });
});

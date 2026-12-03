import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Seller from "../app/models/seller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "seller-pw-test-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("seller changes the password from the profile page - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);

  const OLD = "oldpass123";
  let seller;
  let other;
  let auth;

  const make = async (n) => {
    const s = new Seller({
      name: `Seller ${n}`, email: `seller${n}@test.com`, phone: `98765432${n}0`, password: OLD, shopName: `Shop ${n}`,
      isVerified: true, isActive: true, applicationStatus: "approved",
    });
    await s.save();
    return s;
  };
  const sign = (s, role = "seller") => `Bearer ${jwt.sign({ id: String(s._id), role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const change = (body, header = auth) => request(app).post("/api/seller/change-password").set("Authorization", header).send(body);
  const login = (password, s = seller) => request(app).post("/api/seller/login").send({ email: s.email, password });
  const hashOf = async (s) => (await Seller.findById(s._id).select("+password").lean()).password;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `sellerpw_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    seller = await make(1);
    other = await make(2);
    auth = sign(seller);
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it("the right old password + a good new one: the new password works at login, the old one stops working", async () => {
    const res = await change({ currentPassword: OLD, newPassword: "brandNew456" });
    expect(res.status).toBe(200);
    expect((await login("brandNew456")).status).toBe(200);
    expect((await login(OLD)).status).toBe(401);
  });

  it("the new password is stored hashed (never as typed) and the response never carries a password", async () => {
    const res = await change({ currentPassword: OLD, newPassword: "brandNew456" });
    expect(JSON.stringify(res.body)).not.toContain("brandNew456");
    const stored = await hashOf(seller);
    expect(stored).not.toBe("brandNew456");
    expect(await bcrypt.compare("brandNew456", stored)).toBe(true);
  });

  it("a wrong old password is refused with 400 (not 401, so the app does not log the seller out) and nothing changes", async () => {
    const before = await hashOf(seller);
    const res = await change({ currentPassword: "wrongpass999", newPassword: "brandNew456" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/current password is incorrect/i);
    expect(await hashOf(seller)).toBe(before);
    expect((await login(OLD)).status).toBe(200);
  });

  it.each([
    ["no old password", { newPassword: "brandNew456" }, /current password/i],
    ["a new password shorter than 8", { currentPassword: OLD, newPassword: "short12" }, /at least 8/i],
    ["no new password", { currentPassword: OLD }, /at least 8/i],
    ["a new password longer than 128", { currentPassword: OLD, newPassword: "a".repeat(129) }, /too long/i],
    ["the same password again", { currentPassword: OLD, newPassword: OLD }, /different/i],
    ["a number instead of text", { currentPassword: OLD, newPassword: 12345678 }, /at least 8/i],
    ["an object instead of text (injection try)", { currentPassword: { $ne: "" }, newPassword: "brandNew456" }, /current password/i],
  ])("%s: refused with 400 and the password stays the same", async (_label, body, message) => {
    const before = await hashOf(seller);
    const res = await change(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
    expect(await hashOf(seller)).toBe(before);
  });

  it("only the logged-in seller's own password changes, never another seller's", async () => {
    const otherBefore = await hashOf(other);
    expect((await change({ currentPassword: OLD, newPassword: "brandNew456" })).status).toBe(200);
    expect(await hashOf(other)).toBe(otherBefore);
    expect((await login(OLD, other)).status).toBe(200);
  });

  it("a request body cannot name another seller: the id always comes from the login token", async () => {
    const res = await change({ currentPassword: OLD, newPassword: "brandNew456", id: String(other._id), sellerId: String(other._id) });
    expect(res.status).toBe(200);
    expect((await login(OLD, other)).status).toBe(200);
    expect((await login("brandNew456")).status).toBe(200);
  });

  it("no login, a broken token, or a customer/admin login: all refused and no password changes", async () => {
    const before = await hashOf(seller);
    const body = { currentPassword: OLD, newPassword: "brandNew456" };
    expect((await request(app).post("/api/seller/change-password").send(body)).status).toBe(401);
    expect((await change(body, "Bearer not.a.token")).status).toBe(401);
    expect((await change(body, sign(seller, "customer"))).status).toBe(403);
    expect(await hashOf(seller)).toBe(before);
  });

  it("it can be done again: old -> new -> newer", async () => {
    expect((await change({ currentPassword: OLD, newPassword: "brandNew456" })).status).toBe(200);
    expect((await change({ currentPassword: "brandNew456", newPassword: "evenNewer789" })).status).toBe(200);
    expect((await login("evenNewer789")).status).toBe(200);
    expect((await login("brandNew456")).status).toBe(401);
  });

  it("changing the password does not touch the other profile details", async () => {
    await change({ currentPassword: OLD, newPassword: "brandNew456" });
    const s = await Seller.findById(seller._id).lean();
    expect([s.name, s.email, s.phone, s.shopName, s.isVerified, s.isActive]).toEqual(["Seller 1", "seller1@test.com", "9876543210", "Shop 1", true, true]);
  });
});

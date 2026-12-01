import mongoose from "mongoose";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "rider-photo-secret";

// The picture store is faked: nothing leaves this machine.
const uploadToCloudinary = jest.fn(async () => "https://res.example.test/delivery/profiles/new-photo.jpg");
jest.unstable_mockModule("../app/services/mediaService.js", () => ({
  uploadToCloudinary,
  uploadMedia: uploadToCloudinary,
  default: { uploadToCloudinary },
}));
jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: deliveryRoutes } = await import("../app/routes/deliveryAuth.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/** A rider changes his own picture: image only, 5 MB at most, only his own record, and the other details stay untouched. */
(RUN ? describe : describe.skip)("rider profile photo - real DB", () => {
  let rider, other;
  const app = express();
  app.use(express.json());
  app.use("/api/delivery", deliveryRoutes);
  const tokenFor = (r, role = "delivery") => `Bearer ${jwt.sign({ id: String(r._id), role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `rider_photo_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    uploadToCloudinary.mockClear();
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    rider = await Delivery.create({ name: "Ravi", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true, address: "Old address", bloodGroup: "O+" });
    other = await Delivery.create({ name: "Other", phone: `93000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const send = (token, buf, name, type) => {
    const r = request(app).post("/api/delivery/profile-photo");
    if (token) r.set("Authorization", token);
    return buf ? r.attach("file", buf, { filename: name, contentType: type }) : r;
  };

  test("a PNG is saved as the rider's picture and the rest of his profile is untouched", async () => {
    const res = await send(tokenFor(rider), png, "me.png", "image/png");
    expect(res.status).toBe(200);
    expect(res.body.result.profileImage).toBe("https://res.example.test/delivery/profiles/new-photo.jpg");
    const saved = await Delivery.findById(rider._id).lean();
    expect(saved.profileImage).toBe("https://res.example.test/delivery/profiles/new-photo.jpg");
    expect(saved).toMatchObject({ name: "Ravi", address: "Old address", bloodGroup: "O+" });
    expect(uploadToCloudinary).toHaveBeenCalledTimes(1);
    expect(uploadToCloudinary.mock.calls[0][1]).toBe("delivery/profiles");
  });

  test("changing it again replaces the old picture", async () => {
    await Delivery.updateOne({ _id: rider._id }, { $set: { profileImage: "https://old.example.test/a.jpg" } });
    const res = await send(tokenFor(rider), png, "me.webp", "image/webp");
    expect(res.status).toBe(200);
    expect((await Delivery.findById(rider._id).lean()).profileImage).toBe("https://res.example.test/delivery/profiles/new-photo.jpg");
  });

  test("it only ever changes the caller's own record", async () => {
    await send(tokenFor(rider), png, "me.png", "image/png");
    expect((await Delivery.findById(other._id).lean()).profileImage || "").toBe("");
  });

  test("a PDF, a GIF and a text file are refused and nothing is uploaded", async () => {
    for (const [name, type] of [["a.pdf", "application/pdf"], ["a.gif", "image/gif"], ["a.txt", "text/plain"]]) {
      const res = await send(tokenFor(rider), Buffer.from("x"), name, type);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("The photo must be a JPG, PNG or WebP image");
    }
    expect(uploadToCloudinary).not.toHaveBeenCalled();
    expect((await Delivery.findById(rider._id).lean()).profileImage || "").toBe("");
  });

  test("a picture over 5 MB is refused", async () => {
    const res = await send(tokenFor(rider), Buffer.alloc(5 * 1024 * 1024 + 10, 1), "big.jpg", "image/jpeg");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("The photo is too big. Choose one under 5 MB.");
    expect(uploadToCloudinary).not.toHaveBeenCalled();
  });

  test("no file at all is refused", async () => {
    const res = await send(tokenFor(rider), null);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Please choose a photo");
  });

  test("a failing picture store does not save a broken link", async () => {
    uploadToCloudinary.mockRejectedValueOnce(new Error("storage down"));
    const res = await send(tokenFor(rider), png, "me.png", "image/png");
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await Delivery.findById(rider._id).lean()).profileImage || "").toBe("");
  });

  test("a customer or seller token and no token are refused", async () => {
    expect((await send(tokenFor(rider, "user"), png, "me.png", "image/png")).status).toBe(403);
    expect((await send(tokenFor(rider, "seller"), png, "me.png", "image/png")).status).toBe(403);
    expect((await send(null, png, "me.png", "image/png")).status).toBe(401);
    expect(uploadToCloudinary).not.toHaveBeenCalled();
  });
});

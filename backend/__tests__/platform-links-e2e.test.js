import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import PlatformLink from "../app/models/platformLink.js";
import { cleanPlatformLink } from "../app/controller/admin/platformLinkController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "links-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));
const { default: setupRoutes } = await import("../app/routes/index.js");
jest.setTimeout(120000);

describe("platform links: cleaning what the admin typed", () => {
  it("keeps a good link, adds https:// when missing", () => {
    expect(cleanPlatformLink({ label: "  Google   Drive ", url: "drive.google.com/x" })).toEqual({ label: "Google Drive", url: "https://drive.google.com/x" });
    expect(cleanPlatformLink({ label: "A", url: "http://example.com" }).url).toBe("http://example.com");
  });
  it("refuses empty, bad and dangerous ones", () => {
    expect(cleanPlatformLink({ label: "", url: "a.com" }).error).toMatch(/name/);
    expect(cleanPlatformLink({ label: "A", url: "" }).error).toMatch(/address/);
    expect(cleanPlatformLink({ label: "A", url: "a b.com" }).error).toMatch(/spaces/);
    expect(cleanPlatformLink({ label: "A", url: "javascript:alert(1)" }).error).toMatch(/http/);
    expect(cleanPlatformLink({ label: "A", url: "notalink" }).error).toMatch(/does not look/);
  });
});

const RUN = process.env.RUN_E2E_TESTS === "true" && !!process.env.MONGO_URI_E2E;
(RUN ? describe : describe.skip)("platform links: save, change, remove", () => {
  let app;
  const adminTok = `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const call = (m, url, body) => request(app)[m](`/api/admin/platform-links${url}`).set("Authorization", adminTok).send(body);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E);
    await PlatformLink.deleteMany({});
    app = express();
    app.use(express.json());
    setupRoutes(app);
  });
  afterAll(async () => {
    await PlatformLink.deleteMany({});
    await mongoose.disconnect();
  });

  it("needs an admin login", async () => {
    expect((await request(app).get("/api/admin/platform-links")).status).toBe(401);
  });
  it("add, list, edit, remove", async () => {
    const a = await call("post", "", { label: "Drive", url: "drive.google.com" });
    expect(a.status).toBe(201);
    expect(a.body.result.url).toBe("https://drive.google.com");
    const dup = await call("post", "", { label: "Again", url: "https://drive.google.com" });
    expect(dup.status).toBe(400);
    expect(dup.body.message).toMatch(/already saved/);
    expect((await call("post", "", { label: "Bad", url: "ftp://x.com" })).status).toBe(400);
    await call("post", "", { label: "Mail", url: "https://mail.google.com" });
    const list = await call("get", "");
    expect(list.body.results.map((l) => l.label)).toEqual(["Drive", "Mail"]);
    const edit = await call("put", `/${a.body.result._id}`, { label: "My Drive", url: "https://drive.google.com/drive" });
    expect(edit.status).toBe(200);
    expect(edit.body.result.label).toBe("My Drive");
    expect((await call("delete", `/${a.body.result._id}`)).status).toBe(200);
    expect((await call("delete", `/${a.body.result._id}`)).status).toBe(404);
    expect((await call("delete", "/not-an-id")).status).toBe(404);
    expect((await call("get", "")).body.results).toHaveLength(1);
  });
});

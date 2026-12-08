import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import { maybeRefreshToken, verifyToken } from "../app/middleware/authMiddleware.js";

const SECRET = "test-sliding-session-secret";
const DAY = 24 * 60 * 60;

describe("sliding session: an active person is not logged out", () => {
  const OLD_ENV = { ...process.env };
  beforeAll(() => {
    process.env.JWT_SECRET = SECRET;
    process.env.JWT_EXPIRES_IN = "30d";
  });
  afterAll(() => {
    process.env = OLD_ENV;
  });

  const fakeRes = () => {
    const headers = {};
    return { headers, setHeader: (k, v) => { headers[k] = v; } };
  };
  const tokenAged = (claims, { lifeDays, ageDays }) => {
    const iat = Math.floor(Date.now() / 1000) - ageDays * DAY;
    return jwt.sign({ ...claims, iat }, SECRET, { expiresIn: lifeDays * DAY });
  };

  it("a token in the first half of its life is left alone", () => {
    const decoded = jwt.decode(tokenAged({ id: "s1", role: "seller" }, { lifeDays: 30, ageDays: 5 }));
    const res = fakeRes();
    expect(maybeRefreshToken(res, decoded)).toBeNull();
    expect(res.headers["X-Refreshed-Token"]).toBeUndefined();
  });

  it("a token past half of its life is renewed for the same person and role (30 more days)", () => {
    const decoded = jwt.decode(tokenAged({ id: "s1", role: "seller" }, { lifeDays: 30, ageDays: 20 }));
    const res = fakeRes();
    const fresh = maybeRefreshToken(res, decoded);
    expect(fresh).toBeTruthy();
    expect(res.headers["X-Refreshed-Token"]).toBe(fresh);
    const next = jwt.verify(fresh, SECRET);
    expect(next.id).toBe("s1");
    expect(next.role).toBe("seller");
    expect(next.exp - next.iat).toBe(30 * DAY);
    expect(next.exp).toBeGreaterThan(decoded.exp);
  });

  it("a staff admin keeps its role id (rid) when renewed", () => {
    const decoded = jwt.decode(tokenAged({ id: "a1", role: "admin", rid: "r9" }, { lifeDays: 1, ageDays: 0.7 }));
    const fresh = maybeRefreshToken(fakeRes(), decoded);
    expect(jwt.verify(fresh, SECRET).rid).toBe("r9");
  });

  it("works for every panel: customer, delivery, seller, admin", () => {
    for (const role of ["customer", "delivery", "seller", "admin"]) {
      const decoded = jwt.decode(tokenAged({ id: "x", role }, { lifeDays: 10, ageDays: 8 }));
      expect(maybeRefreshToken(fakeRes(), decoded)).toBeTruthy();
    }
  });

  it("a token with extra claims (a special / one-time token) is never renewed", () => {
    const decoded = jwt.decode(tokenAged({ id: "s1", role: "seller", purpose: "password-reset" }, { lifeDays: 1, ageDays: 0.9 }));
    expect(maybeRefreshToken(fakeRes(), decoded)).toBeNull();
  });

  it("an unknown role or a token without id/iat/exp is never renewed", () => {
    expect(maybeRefreshToken(fakeRes(), { id: "x", role: "superuser", iat: 1, exp: 2 })).toBeNull();
    expect(maybeRefreshToken(fakeRes(), { role: "seller", iat: 1, exp: 2 })).toBeNull();
    expect(maybeRefreshToken(fakeRes(), { id: "x", role: "seller" })).toBeNull();
    expect(maybeRefreshToken(fakeRes(), null)).toBeNull();
  });

  it("through a real request: a half-used seller token gets X-Refreshed-Token, a young one does not, a dead one is 401", async () => {
    const app = express();
    app.get("/ping", verifyToken, (req, res) => res.json({ ok: true, id: req.user.id }));

    const old = tokenAged({ id: "s7", role: "seller" }, { lifeDays: 30, ageDays: 20 });
    const a = await request(app).get("/ping").set("Authorization", `Bearer ${old}`);
    expect(a.status).toBe(200);
    expect(a.headers["x-refreshed-token"]).toBeTruthy();
    expect(jwt.verify(a.headers["x-refreshed-token"], SECRET).id).toBe("s7");

    const young = tokenAged({ id: "s7", role: "seller" }, { lifeDays: 30, ageDays: 1 });
    const b = await request(app).get("/ping").set("Authorization", `Bearer ${young}`);
    expect(b.status).toBe(200);
    expect(b.headers["x-refreshed-token"]).toBeUndefined();

    const dead = tokenAged({ id: "s7", role: "seller" }, { lifeDays: 1, ageDays: 3 });
    const c = await request(app).get("/ping").set("Authorization", `Bearer ${dead}`);
    expect(c.status).toBe(401);
    expect(c.headers["x-refreshed-token"]).toBeUndefined();
  });
});

import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { jest } from "@jest/globals";

process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "delivered-block-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: orderRoutes } = await import("../app/routes/orderRoutes.js");

/**
 * POST /api/orders/:id/delivered pays everybody out (seller payout, rider payout, admin earning).
 * A seller is paid from delivery, so a seller must never be able to call it for their own order.
 * (It used to allow role "seller", with no OTP and no status check.)
 */
describe("POST /api/orders/:id/delivered is closed to sellers", () => {
  const app = express();
  app.use(express.json());
  app.use("/api/orders", orderRoutes);

  const tok = (role) => `Bearer ${jwt.sign({ id: "64b000000000000000000001", role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;
  const deliver = (token) => {
    const r = request(app).post("/api/orders/ORD-ANY/delivered").send({});
    return token ? r.set("Authorization", token) : r;
  };

  it("a seller is refused (403) and never reaches the settlement code", async () => {
    const res = await deliver(tok("seller"));
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("Access denied");
  });

  it("a customer is refused (403)", async () => {
    expect((await deliver(tok("user"))).status).toBe(403);
    expect((await deliver(tok("customer"))).status).toBe(403);
  });

  it("no token is refused (401)", async () => {
    expect((await deliver(null)).status).toBe(401);
  });

  it("the delivery partner is NOT stopped by the role check (the rider still completes deliveries)", async () => {
    // an id that cannot be an order makes the controller answer before it needs the database
    const res = await request(app).post("/api/orders/%20/delivered").set("Authorization", tok("delivery")).send({});
    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(401);
  });
});

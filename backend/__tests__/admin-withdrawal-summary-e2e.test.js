import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Transaction from "../app/models/transaction.js";
import Seller from "../app/models/seller.js";
import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { getSellerWithdrawalsData, getDeliveryWithdrawalsData } = await import("../app/services/admin/walletAdminService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * Admin > Money Requests. The tab badge showed "1" for a request that was already Settled (it counted every
 * request, not the ones waiting). The server now sends counts over ALL requests, whatever page or filter is on screen.
 */
(RUN ? describe : describe.skip)("admin Money Requests: counts of what is waiting - real DB", () => {
  let seller, rider;
  const page = { page: 1, limit: 25, skip: 0 };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `admin_wd_summary_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved" });
    rider = await Delivery.create({ name: "Ravi", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const withdrawal = (user, userModel, amount, status, ref) =>
    Transaction.create({ user: user._id, userModel, type: "Withdrawal", amount: -amount, status, reference: ref });

  test("the customer's case: one SETTLED request -> nothing waiting (the badge must not show 1)", async () => {
    await withdrawal(seller, "Seller", 900, "Settled", "WDR-1");
    const all = await getSellerWithdrawalsData({ ...page, status: "all" });
    expect(all.total).toBe(1); // one request in the list, as before
    expect(all.summary).toEqual({ pendingCount: 0, pendingAmount: 0, settledCount: 1 });
  });

  test("a new request makes the pending count 1, with its amount", async () => {
    await withdrawal(seller, "Seller", 900, "Settled", "WDR-1");
    await withdrawal(seller, "Seller", 500, "Pending", "WDR-2");
    const all = await getSellerWithdrawalsData({ ...page, status: "all" });
    expect(all.summary).toEqual({ pendingCount: 1, pendingAmount: 500, settledCount: 1 });
  });

  test("Processing counts as waiting too", async () => {
    await withdrawal(seller, "Seller", 300, "Processing", "WDR-3");
    expect((await getSellerWithdrawalsData({ ...page })).summary.pendingCount).toBe(1);
  });

  test("the counts do not change with the filter on screen (Settled filter must not make Pending read 0)", async () => {
    await withdrawal(seller, "Seller", 900, "Settled", "WDR-1");
    await withdrawal(seller, "Seller", 500, "Pending", "WDR-2");
    const settledOnly = await getSellerWithdrawalsData({ ...page, status: "Settled" });
    expect(settledOnly.items).toHaveLength(1);
    expect(settledOnly.summary).toEqual({ pendingCount: 1, pendingAmount: 500, settledCount: 1 });
  });

  test("the Pending filter lists Pending and Processing requests", async () => {
    await withdrawal(seller, "Seller", 500, "Pending", "WDR-2");
    await withdrawal(seller, "Seller", 300, "Processing", "WDR-3");
    await withdrawal(seller, "Seller", 900, "Settled", "WDR-1");
    const waiting = await getSellerWithdrawalsData({ ...page, status: "Pending" });
    expect(waiting.items.map((t) => t.reference).sort()).toEqual(["WDR-2", "WDR-3"]);
  });

  test("a rider's requests are counted separately from the sellers'", async () => {
    await withdrawal(seller, "Seller", 900, "Settled", "WDR-1");
    await withdrawal(rider, "Delivery", 200, "Pending", "WDR-R1");
    const sellers = await getSellerWithdrawalsData({ ...page });
    const riders = await getDeliveryWithdrawalsData({ ...page });
    expect(sellers.summary.pendingCount).toBe(0);
    expect(riders.summary).toEqual({ pendingCount: 1, pendingAmount: 200, settledCount: 0 });
  });

  test("a filter value from the URL is never used as a pattern (no crash, no match-all)", async () => {
    await withdrawal(seller, "Seller", 900, "Settled", "WDR-1");
    const res = await getSellerWithdrawalsData({ ...page, status: "(.*" });
    expect(res.items).toHaveLength(0);
    const res2 = await getSellerWithdrawalsData({ ...page, status: ".*" });
    expect(res2.items).toHaveLength(0);
  });
});

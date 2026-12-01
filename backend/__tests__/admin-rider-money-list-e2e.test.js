import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Wallet from "../app/models/wallet.js";
import Transaction from "../app/models/transaction.js";
import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { getDeliveryPartners } = await import("../app/controller/admin/deliveryController.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/** Admin > All Drivers: every rider with his money, and filters that really work on the server. */
(RUN ? describe : describe.skip)("admin rider list: money and filters - real DB", () => {
  let online, offline, blocked;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `admin_rider_list_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const mk = (name, n, extra) => Delivery.create({ name, phone: `9${n}000${s.slice(-5)}`, password: "Password@123", isVerified: true, vehicleNumber: `MP09-${n}`, ...extra });
    online = await mk("Ravi Online", 1, { isActive: true, isOnline: true });
    offline = await mk("Omkar Offline", 2, { isActive: true, isOnline: false });
    blocked = await mk("Bhola Blocked", 3, { isActive: false, isOnline: false });
    // Ravi: holds 1000 of customer cash, can withdraw 30, earned 60 (one online order paid to the wallet + one COD order kept from cash)
    await Wallet.create({ ownerType: "DELIVERY_PARTNER", ownerId: online._id, availableBalance: 30, pendingBalance: 0, cashInHand: 1000, totalCredited: 30, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    await Transaction.create({ user: online._id, userModel: "Delivery", type: "Delivery Earning", amount: 30, status: "Settled", reference: "DEL-ERN-A" });
    await Transaction.create({ user: online._id, userModel: "Delivery", type: "Delivery Earning", amount: 30, status: "Settled", reference: "DEL-ERN-B" });
    await Transaction.create({ user: online._id, userModel: "Delivery", type: "Withdrawal", amount: -20, status: "Pending", reference: "WDR-A" });
    await Transaction.create({ user: online._id, userModel: "Delivery", type: "Delivery Earning", amount: 30, status: "Pending", reference: "DEL-ERN-C" }); // not settled: not counted
    await Wallet.create({ ownerType: "DELIVERY_PARTNER", ownerId: offline._id, availableBalance: 0, pendingBalance: 0, cashInHand: 0, totalCredited: 0, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const list = async (query = {}) => {
    let out;
    await getDeliveryPartners({ query: { page: 1, limit: 25, ...query }, user: { id: "x" } }, { status() { return this; }, json(b) { out = b; return this; } });
    return out.result;
  };
  const names = (r) => r.items.map((i) => i.name).sort();

  test("every rider is listed with his money", async () => {
    const r = await list();
    expect(r.items).toHaveLength(3);
    const ravi = r.items.find((i) => i.name === "Ravi Online");
    expect(ravi.money).toEqual({ cashInHand: 1000, withdrawable: 30, totalEarned: 60, withdrawalPending: 20 });
  });

  test("the counts at the top cover ALL riders, whatever filter is on screen", async () => {
    const all = await list();
    expect(all.counts).toEqual({ total: 3, available: 1, offline: 1, deactivated: 1, withCash: 1 });
    const filtered = await list({ status: "offline" });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.counts).toEqual({ total: 3, available: 1, offline: 1, deactivated: 1, withCash: 1 });
  });

  test("a rider with no wallet or no history shows zeros, not blanks", async () => {
    const r = await list();
    const bhola = r.items.find((i) => i.name === "Bhola Blocked");
    expect(bhola.money).toEqual({ cashInHand: 0, withdrawable: 0, totalEarned: 0, withdrawalPending: 0 });
  });

  test("filters: available = online, offline = offline and not blocked, deactivated = blocked", async () => {
    expect(names(await list({ status: "available" }))).toEqual(["Ravi Online"]);
    expect(names(await list({ status: "offline" }))).toEqual(["Omkar Offline"]);
    expect(names(await list({ status: "deactivated" }))).toEqual(["Bhola Blocked"]);
    expect(names(await list({ status: "all" }))).toEqual(["Bhola Blocked", "Omkar Offline", "Ravi Online"]);
  });

  test("filter 'has cash to hand over' lists only the riders holding customer cash", async () => {
    const r = await list({ hasCash: "true" });
    expect(names(r)).toEqual(["Ravi Online"]);
    expect(r.total).toBe(1);
  });

  test("search by name, phone or vehicle number works on the server (and stays within the filter)", async () => {
    expect(names(await list({ search: "omkar" }))).toEqual(["Omkar Offline"]);
    expect(names(await list({ search: "MP09-3" }))).toEqual(["Bhola Blocked"]);
    expect(names(await list({ search: "Ravi", status: "offline" }))).toEqual([]);
  });

  test("typed search text is never used as a pattern (no crash, no match-all)", async () => {
    expect((await list({ search: "(.*" })).items).toHaveLength(0);
    expect((await list({ search: ".*" })).items).toHaveLength(0);
  });
});

import { jest, describe, it, expect, beforeEach } from "@jest/globals";

const sendEachForMulticast = jest.fn(async (m) => ({ successCount: m.tokens.length, failureCount: 0, responses: m.tokens.map(() => ({ success: true })) }));
jest.unstable_mockModule("firebase-admin", () => ({ default: { messaging: () => ({ sendEachForMulticast }) } }));
jest.unstable_mockModule("../app/config/firebaseAdmin.js", () => ({ getFirebaseAdminApp: () => ({}) }));

const { splitSellerRingTokens } = await import("../app/modules/notifications/sellerOrderRing.js");
const { sendFCM } = await import("../app/modules/notifications/firebase.service.js");

const now = Date.now();
const tokens = [
  { _id: "1", token: "web", platform: "web", device: "Chrome" },
  { _id: "2", token: "old-app", platform: "app" },
  { _id: "3", token: "native", platform: "app", device: "seller-native Android 33" },
];
const newOrder = { role: "seller", type: "NEW_ORDER", createdAt: new Date(now - 2000) };

describe("seller new-order ringing push", () => {
  beforeEach(() => sendEachForMulticast.mockClear());

  it("only the native seller app gets the ringing message, for the time left in the 5 minute window", () => {
    const r = splitSellerRingTokens(newOrder, tokens, now);
    expect(r.ringing.map((t) => t.token)).toEqual(["native"]);
    expect(r.normal.map((t) => t.token)).toEqual(["web", "old-app"]);
    expect(r.ringMs).toBe(298000);
  });

  it("everything else stays a normal push: other events, other roles, and a window that is over", () => {
    for (const n of [
      { ...newOrder, type: "ORDER_CANCELLED" },
      { ...newOrder, role: "customer" },
      { ...newOrder, createdAt: new Date(now - 600000) },
    ]) {
      expect(splitSellerRingTokens(n, tokens, now).ringing).toEqual([]);
      expect(splitSellerRingTokens(n, tokens, now).normal).toHaveLength(3);
    }
  });

  it("the ringing message is data only (strings), the normal one keeps its notification", async () => {
    await sendFCM(["native"], { title: "New Order", body: "New order #1 received.", data: { orderId: "1", alert: "new_order", ringMs: 298000 }, dataOnly: true, ttlMs: 298000 });
    await sendFCM(["web"], { title: "New Order", body: "x", data: { orderId: "1" } });
    const [ringing, normal] = sendEachForMulticast.mock.calls.map((c) => c[0]);
    expect(ringing.notification).toBeUndefined();
    expect(ringing.data).toMatchObject({ orderId: "1", alert: "new_order", ringMs: "298000", title: "New Order", body: "New order #1 received." });
    expect(ringing.android).toEqual({ priority: "high", ttl: 298000 });
    expect(normal.notification).toMatchObject({ title: "New Order", body: "x" });
  });
});

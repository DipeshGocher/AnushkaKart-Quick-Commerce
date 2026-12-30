/**
 * Real database: the admin's "play once / keep ringing" choice travels from Settings to the push.
 * Runs only with RUN_E2E_TESTS=true and MONGO_URI_E2E (never falls back to MONGO_URI).
 */
import { jest, describe, it, expect, beforeAll, afterAll, beforeEach } from "@jest/globals";

const sent = [];
jest.unstable_mockModule("firebase-admin", () => ({
  default: {
    messaging: () => ({
      sendEachForMulticast: async (m) => {
        sent.push(m);
        return { successCount: m.tokens.length, failureCount: 0, responses: m.tokens.map(() => ({ success: true })) };
      },
    }),
  },
}));
jest.unstable_mockModule("../app/config/firebaseAdmin.js", () => ({ getFirebaseAdminApp: () => ({}) }));
jest.unstable_mockModule("../app/modules/notifications/notification.queue.js", () => ({
  notificationQueue: { process: jest.fn(), on: jest.fn() },
  notificationDeadQueue: { add: jest.fn() },
  NOTIFICATION_JOB_NAMES: { SEND: "send", DEAD_LETTER: "dead" },
  getNotificationQueueStats: async () => ({}),
}));

const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("seller order voice setting - real DB", () => {
  let mongoose, Setting, PushToken, Notification, controller, worker;
  const seller = "67f000000000000000000009";

  const call = async (handler, body) => {
    let out;
    const res = { status(code) { this.code = code; return this; }, json(data) { out = { code: this.code, ...data }; return this; } };
    await handler({ body, user: { id: seller, role: "admin" }, headers: {}, query: {} }, res);
    return out;
  };

  const pushNewOrder = async () => {
    sent.length = 0;
    const n = await Notification.create({
      userId: seller, role: "seller", recipient: seller, recipientModel: "Seller", type: "NEW_ORDER",
      title: "New Order", body: "New order #A1 received.", message: "New order #A1 received.", data: { orderId: "A1" }, channel: "push", provider: "fcm",
    });
    await worker.deliverNotificationById(n._id);
    return { ringing: sent.find((m) => !m.notification), normal: sent.find((m) => m.notification) };
  };

  beforeAll(async () => {
    mongoose = (await import("mongoose")).default;
    await mongoose.connect(process.env.MONGO_URI_E2E);
    Setting = (await import("../app/models/setting.js")).default;
    PushToken = (await import("../app/modules/notifications/token.model.js")).default;
    Notification = (await import("../app/modules/notifications/notification.model.js")).default;
    controller = await import("../app/controller/settingsController.js");
    worker = await import("../app/modules/notifications/notification.worker.js");
  }, 30000);

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await PushToken.create([
      { userId: seller, role: "seller", userModel: "Seller", token: "native", platform: "app", device: "seller-native Android 33" },
      { userId: seller, role: "seller", userModel: "Seller", token: "web", platform: "web" },
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it("default is play once", async () => {
    const got = await call(controller.getPublicSettings, {});
    expect(got.result.sellerOrderRingRepeat ?? false).toBe(false);
    const { ringing, normal } = await pushNewOrder();
    expect(ringing.tokens).toEqual(["native"]);
    expect(ringing.data.loop).toBe("0");
    expect(normal.tokens).toEqual(["web"]);
  });

  it("the admin switches it on and off; the value is saved, read back and sent with the order", async () => {
    for (const [value, loop] of [[true, "1"], [false, "0"]]) {
      const saved = await call(controller.updateSettings, { sellerOrderRingRepeat: value });
      expect(saved.code).toBe(200);
      expect((await Setting.findOne({}).lean()).sellerOrderRingRepeat).toBe(value);
      expect((await call(controller.getPublicSettings, {})).result.sellerOrderRingRepeat).toBe(value);
      expect((await pushNewOrder()).ringing.data.loop).toBe(loop);
    }
  });
});

import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Seller from "../app/models/seller.js";
import OtpVerification from "../app/models/otpVerification.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "seller-forgot-secret";
// Real-SMS mode, but the SMS sender is replaced below so nothing is sent: we read the OTP from it.
process.env.USE_REAL_SMS = "true";
// the test makes many calls in a minute
process.env.OTP_RATE_LIMIT_MAX = "1000";
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.SELLER_OTP_SEND_LIMIT_PER_WINDOW = "1000";
process.env.SELLER_OTP_VERIFY_LIMIT_PER_WINDOW = "1000";
process.env.SELLER_OTP_RESEND_COOLDOWN_SECONDS = "0";

const sms = jest.fn();
const realSms = await import("../app/services/smsIndiaHubService.js");
jest.unstable_mockModule("../app/services/smsIndiaHubService.js", () => ({
  ...realSms,
  sendSmsIndiaHubOtp: sms,
}));
jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("seller forgot password: OTP to the registered number, then a new password - real DB", () => {
  const app = express();
  app.use(express.json());
  setupRoutes(app);

  const OLD = "oldpass123";
  const PHONE_A = "9876543210";
  const PHONE_B = "9876543220";
  const TEST_NUMBER = "6268423925"; // used to have a fixed OTP 1234 in the code
  let a;
  let b;

  const make = (n, phone, extra = {}) =>
    new Seller({
      name: `Seller ${n}`, email: `seller${n}@test.com`, phone, password: OLD, shopName: `Shop ${n}`,
      isVerified: true, isActive: true, applicationStatus: "approved", ...extra,
    }).save();
  const sendOtp = (rawValue, channel = "phone") => request(app).post("/api/seller/forgot-password/send-otp").send({ channel, rawValue });
  const verifyOtp = (rawValue, otp) => request(app).post("/api/seller/forgot-password/verify-otp").send({ channel: "phone", rawValue, otp });
  const reset = (rawValue, token, newPassword) => request(app).post("/api/seller/reset-password").send({ channel: "phone", rawValue, token, newPassword });
  const login = (s, password) => request(app).post("/api/seller/login").send({ phoneOrEmail: s.phone, emailOrPhone: s.phone, password });
  const lastOtp = () => String(sms.mock.calls.at(-1)[0].otp);
  const lastPhone = () => sms.mock.calls.at(-1)[0].phone;
  const hashOf = async (s) => (await Seller.findById(s._id).select("+password").lean()).password;
  // run all the way to a valid reset token
  const getToken = async (phone) => {
    expect((await sendOtp(phone)).status).toBe(200);
    const res = await verifyOtp(phone, lastOtp());
    expect(res.status).toBe(200);
    return res.body.result?.verificationToken ?? res.body.data?.verificationToken;
  };

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `sellerforgot_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    sms.mockReset();
    sms.mockResolvedValue({ ok: true });
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    a = await make(1, PHONE_A);
    b = await make(2, PHONE_B);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it("the whole way: OTP goes to the typed number, the right OTP shows whose account it is, new password logs in, old one does not", async () => {
    expect((await sendOtp(PHONE_A)).status).toBe(200);
    expect(sms).toHaveBeenCalledTimes(1);
    expect(lastPhone()).toBe(PHONE_A);
    expect(lastOtp()).toMatch(/^\d{4}$/);

    const ver = await verifyOtp(PHONE_A, lastOtp());
    expect(ver.status).toBe(200);
    const result = ver.body.result || ver.body.data;
    expect(result.account).toEqual({ name: "Seller 1", shopName: "Shop 1" });
    expect(result.verificationToken).toBeTruthy();

    expect((await reset(PHONE_A, result.verificationToken, "brandNew456")).status).toBe(200);
    expect((await login(a, "brandNew456")).status).toBe(200);
    expect((await login(a, OLD)).status).toBe(401);
  });

  it("only the seller of that number is touched: another seller's password stays", async () => {
    const otherBefore = await hashOf(b);
    const token = await getToken(PHONE_A);
    expect((await reset(PHONE_A, token, "brandNew456")).status).toBe(200);
    expect(await hashOf(b)).toBe(otherBefore);
    expect((await login(b, OLD)).status).toBe(200);
  });

  it("the OTP is random: the old fixed '1234' for number 6268423925 no longer works", async () => {
    await make(9, TEST_NUMBER);
    jest.spyOn(Math, "random").mockReturnValue(0.5); // the OTP becomes 5500
    expect((await sendOtp(TEST_NUMBER)).status).toBe(200);
    expect(lastOtp()).toBe("5500");
    expect((await verifyOtp(TEST_NUMBER, "1234")).status).toBe(400);
    expect((await verifyOtp(TEST_NUMBER, "5500")).status).toBe(200);
  });

  it("a number that is not registered gets no OTP (and nothing is sent)", async () => {
    const res = await sendOtp("9000000001");
    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/no seller found/i);
    expect(sms).not.toHaveBeenCalled();
  });

  it.each([["9 digits", "987654321"], ["letters", "abcdefghij"], ["empty", ""]])("a wrong number (%s) is refused", async (_l, value) => {
    const res = await sendOtp(value);
    expect([400]).toContain(res.status);
    expect(sms).not.toHaveBeenCalled();
  });

  it("a wrong OTP is refused, and the password is not changed", async () => {
    await sendOtp(PHONE_A);
    const wrong = lastOtp() === "1111" ? "2222" : "1111";
    const before = await hashOf(a);
    expect((await verifyOtp(PHONE_A, wrong)).status).toBe(400);
    expect(await hashOf(a)).toBe(before);
  });

  it("after 5 wrong tries the OTP is burnt: even the right OTP stops working, a new one must be asked", async () => {
    await sendOtp(PHONE_A);
    const right = lastOtp();
    const wrong = right === "1111" ? "2222" : "1111";
    for (let i = 0; i < 5; i += 1) await verifyOtp(PHONE_A, wrong);
    expect((await verifyOtp(PHONE_A, right)).status).toBe(400);
    expect((await sendOtp(PHONE_A)).status).toBe(200);
    expect((await verifyOtp(PHONE_A, lastOtp())).status).toBe(200);
  });

  it("an expired OTP is refused", async () => {
    await sendOtp(PHONE_A);
    const code = lastOtp();
    await OtpVerification.updateOne({ purpose: "seller_reset", target: PHONE_A }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await verifyOtp(PHONE_A, code)).status).toBe(400);
  });

  it("an OTP can be used once: typing the same OTP again after it was accepted is refused", async () => {
    await sendOtp(PHONE_A);
    const code = lastOtp();
    expect((await verifyOtp(PHONE_A, code)).status).toBe(200);
    expect((await verifyOtp(PHONE_A, code)).status).toBe(400);
  });

  it("asking for a new OTP makes the earlier one useless", async () => {
    await sendOtp(PHONE_A);
    const first = lastOtp();
    jest.spyOn(Math, "random").mockReturnValue(0.9); // the second OTP is 9100
    await sendOtp(PHONE_A);
    expect(lastOtp()).toBe("9100");
    if (first !== "9100") expect((await verifyOtp(PHONE_A, first)).status).toBe(400);
    expect((await verifyOtp(PHONE_A, "9100")).status).toBe(200);
  });

  it("a reset can be done once: the same token again is refused and the password stays as set", async () => {
    const token = await getToken(PHONE_A);
    expect((await reset(PHONE_A, token, "brandNew456")).status).toBe(200);
    const again = await reset(PHONE_A, token, "hijacked999");
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/already used|expired/i);
    expect((await login(a, "brandNew456")).status).toBe(200);
    expect((await login(a, "hijacked999")).status).toBe(401);
  });

  it("the token of one number cannot reset another number", async () => {
    const tokenA = await getToken(PHONE_A);
    const before = await hashOf(b);
    const res = await reset(PHONE_B, tokenA, "hijacked999");
    expect(res.status).toBe(400);
    expect(await hashOf(b)).toBe(before);
  });

  it("no token, a made-up token, or a token signed with another key: all refused", async () => {
    const before = await hashOf(a);
    expect((await reset(PHONE_A, undefined, "brandNew456")).status).toBe(400);
    expect((await reset(PHONE_A, "abc.def.ghi", "brandNew456")).status).toBe(400);
    const forged = jwt.sign({ purpose: "seller_reset", channel: "phone", target: PHONE_A, verified: true }, "some-other-secret", { expiresIn: "15m" });
    expect((await reset(PHONE_A, forged, "brandNew456")).status).toBe(400);
    expect(await hashOf(a)).toBe(before);
  });

  it("a token that was never earned (right key but no OTP check happened) is refused", async () => {
    const secret = process.env.SELLER_VERIFICATION_SECRET || process.env.OTP_HASH_SECRET || process.env.JWT_SECRET;
    const token = jwt.sign({ purpose: "seller_reset", channel: "phone", target: PHONE_A, verified: true }, secret, { expiresIn: "15m" });
    const res = await reset(PHONE_A, token, "brandNew456");
    expect(res.status).toBe(400);
    expect((await login(a, OLD)).status).toBe(200);
  });

  it("the sign-up token of a number cannot be used to reset a password", async () => {
    const secret = process.env.SELLER_VERIFICATION_SECRET || process.env.OTP_HASH_SECRET || process.env.JWT_SECRET;
    const signupToken = jwt.sign({ purpose: "seller_signup", channel: "phone", target: PHONE_A, verified: true }, secret, { expiresIn: "2h" });
    expect((await reset(PHONE_A, signupToken, "brandNew456")).status).toBe(400);
  });

  it.each([["shorter than 8", "short12", /at least 8/i], ["longer than 128", "a".repeat(129), /too long/i], ["empty", "", /at least 8/i]])("a new password %s is refused and the token is not used up", async (_l, pw, msg) => {
    const token = await getToken(PHONE_A);
    const before = await hashOf(a);
    const res = await reset(PHONE_A, token, pw);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(msg);
    expect(await hashOf(a)).toBe(before);
    // the seller can fix the typing mistake and carry on with the same OTP check
    expect((await reset(PHONE_A, token, "brandNew456")).status).toBe(200);
  });

  it("asking for OTPs again and again too fast is slowed down (60 s between two OTPs)", async () => {
    process.env.SELLER_OTP_RESEND_COOLDOWN_SECONDS = "60";
    try {
      expect((await sendOtp(PHONE_A)).status).toBe(200);
      const second = await sendOtp(PHONE_A);
      expect(second.status).toBe(429);
      expect(second.body.message).toMatch(/wait/i);
      expect(sms).toHaveBeenCalledTimes(1);
    } finally {
      process.env.SELLER_OTP_RESEND_COOLDOWN_SECONDS = "0";
    }
  });

  it("a seller whose shop is still pending approval can still reset the password (then login says pending, as before)", async () => {
    const p = await make(3, "9876543230", { isVerified: false, applicationStatus: "pending" });
    const token = await getToken(p.phone);
    expect((await reset(p.phone, token, "brandNew456")).status).toBe(200);
    expect((await login(p, "brandNew456")).status).toBe(403);
  });

  it("the OTP and the reset token are never in the send response, and the password is never returned", async () => {
    const send = await sendOtp(PHONE_A);
    expect(JSON.stringify(send.body)).not.toContain(lastOtp());
    expect(JSON.stringify(send.body)).not.toMatch(/token/i);
    const token = await getToken(PHONE_A);
    const res = await reset(PHONE_A, token, "brandNew456");
    expect(JSON.stringify(res.body)).not.toContain("brandNew456");
  });
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { paymentWarnings, visiblePaymentModes } from "../../shared/utils/platformRules.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, "../..");
const BACKEND_APP = path.resolve(here, "../../../../backend/app");

const allOn = {
  local: { cod: true, online: true, upiQr: true },
  shiprocket: { cod: true, online: true, upiQr: true },
};

describe("Payment Modes page: warnings in plain words", () => {
  it("no warning when everything is fine", () => {
    expect(paymentWarnings(allOn, { upiConfigured: true })).toEqual([]);
  });

  it("UPI QR is on but the owner has no UPI ID: says so", () => {
    const w = paymentWarnings(allOn, { upiConfigured: false });
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/have not entered your UPI ID/);
  });

  it("UPI QR is the ONLY mode on and there is no UPI ID: nobody can pay", () => {
    const only = {
      local: { cod: false, online: false, upiQr: true },
      shiprocket: { cod: true, online: true, upiQr: false },
    };
    const w = paymentWarnings(only, { upiConfigured: false });
    expect(w.some((x) => /Local delivery: no payment mode is available/.test(x))).toBe(true);
    // with a UPI ID, local has UPI QR only and courier has cash/online: no common mode for a mixed cart
    expect(paymentWarnings(only, { upiConfigured: true }).some((x) => /both local and courier items/.test(x))).toBe(true);
  });

  it("local and courier share no mode: a mixed cart cannot pay", () => {
    const split = {
      local: { cod: true, online: false, upiQr: false },
      shiprocket: { cod: false, online: true, upiQr: false },
    };
    const w = paymentWarnings(split, { upiConfigured: true });
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/both local and courier items/);
  });

  it("one common mode is enough", () => {
    const common = {
      local: { cod: true, online: true, upiQr: false },
      shiprocket: { cod: false, online: true, upiQr: false },
    };
    expect(paymentWarnings(common, { upiConfigured: true })).toEqual([]);
  });
});

describe("customer screen: UPI QR is not offered without a UPI ID", () => {
  it("hides UPI QR when the saved UPI ID is empty", () => {
    const modes = visiblePaymentModes({ settings: { upiId: "", paymentModes: allOn }, fulfillmentType: "LOCAL" });
    expect(modes.upiQr).toBe(false);
    expect(modes.cod).toBe(true);
  });
  it("shows UPI QR when a UPI ID is saved", () => {
    expect(visiblePaymentModes({ settings: { upiId: "shop@okaxis", paymentModes: allOn }, fulfillmentType: "LOCAL" }).upiQr).toBe(true);
  });
  it("settings that are not loaded yet do not hide anything (the server decides)", () => {
    expect(visiblePaymentModes({ settings: undefined, fulfillmentType: "LOCAL" }).upiQr).toBe(true);
    expect(visiblePaymentModes({ settings: { paymentModes: allOn }, fulfillmentType: "LOCAL" }).upiQr).toBe(true);
  });
  it("the server's answer for the exact cart still wins", () => {
    const m = visiblePaymentModes({ preview: { allowedPaymentModes: { COD: false, ONLINE: true, UPI_QR: false } }, settings: { upiId: "x@okaxis" }, fulfillmentType: "LOCAL" });
    expect(m).toEqual({ cod: false, online: true, upiQr: false });
  });
});

/**
 * Developer / test values must never be baked into the app: a made-up phone number, the developer's e-mail,
 * a fixed UPI ID that customers' money could be sent to, a personal WhatsApp number.
 */
describe("no developer or test details baked into the code", () => {
  const FORBIDDEN = [
    "anushkaconnect@okaxis",
    "8209224481",
    "98765 43210",
    "9876543210",
    "support@appzeto.com",
    "support@anushkaconnect.com",
    "Corporate House, RNT Marg",
    "Freshness guaranteed",
  ];
  const skipDir = new Set(["node_modules", "__tests__", "dist", ".git"]);

  const walk = (dir, out = []) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        if (!skipDir.has(name)) walk(full, out);
      } else if (/\.(js|jsx)$/.test(name)) {
        out.push(full);
      }
    }
    return out;
  };

  const find = (root) => {
    const hits = [];
    for (const file of walk(root)) {
      const text = fs.readFileSync(file, "utf8");
      for (const bad of FORBIDDEN) {
        if (text.includes(bad)) hits.push(`${path.relative(root, file)}: ${bad}`);
      }
    }
    return hits;
  };

  it("the customer app has none", () => {
    expect(find(path.join(SRC, "modules/customer"))).toEqual([]);
    expect(find(path.join(SRC, "core"))).toEqual([]);
    expect(find(path.join(SRC, "shared"))).toEqual([]);
  });

  it("the admin app has none (the Settings and Layout pages used to pre-fill them)", () => {
    expect(find(path.join(SRC, "modules/admin"))).toEqual([]);
  });

  it("the server has none (the settings defaults used to carry them)", () => {
    expect(find(BACKEND_APP)).toEqual([]);
  });
});

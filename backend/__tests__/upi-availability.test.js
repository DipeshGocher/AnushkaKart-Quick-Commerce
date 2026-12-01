import { allowedPaymentModesFor, withUpiAvailability, normalizePaymentModes } from "../app/services/platformRulesService.js";

/**
 * UPI QR needs the owner's own UPI ID. With none saved, the QR would point nowhere (or at someone else's
 * account), so customers must not be offered UPI QR at all.
 */
const allOn = {
  local: { cod: true, online: true, upiQr: true },
  shiprocket: { cod: true, online: true, upiQr: true },
};

describe("UPI QR is only offered when the owner has a UPI ID", () => {
  it("no UPI ID: UPI QR is off for local and courier, the other modes are untouched", () => {
    const out = withUpiAvailability(allOn, { upiId: "" });
    expect(out.local).toEqual({ cod: true, online: true, upiQr: false });
    expect(out.shiprocket).toEqual({ cod: true, online: true, upiQr: false });
  });

  it("a blank or whitespace UPI ID counts as none", () => {
    expect(withUpiAvailability(allOn, { upiId: "   " }).local.upiQr).toBe(false);
    expect(withUpiAvailability(allOn, {}).local.upiQr).toBe(false);
  });

  it("with a UPI ID nothing changes", () => {
    expect(withUpiAvailability(allOn, { upiId: "shop@okaxis" })).toBe(allOn);
  });

  it("the admin's own switch is respected: off stays off even with a UPI ID", () => {
    const offLocal = { ...allOn, local: { ...allOn.local, upiQr: false } };
    expect(withUpiAvailability(offLocal, { upiId: "shop@okaxis" }).local.upiQr).toBe(false);
  });

  it("no settings document at all (start-up, unit tests): nothing is changed", () => {
    expect(withUpiAvailability(allOn, null)).toBe(allOn);
  });

  it("the checkout then offers COD and online, but not UPI QR", () => {
    const modes = withUpiAvailability(normalizePaymentModes({}), { upiId: "" });
    expect(allowedPaymentModesFor(["LOCAL"], modes)).toEqual({ COD: true, ONLINE: true, UPI_QR: false });
    expect(allowedPaymentModesFor(["LOCAL", "SHIPROCKET"], modes)).toEqual({ COD: true, ONLINE: true, UPI_QR: false });
  });
});

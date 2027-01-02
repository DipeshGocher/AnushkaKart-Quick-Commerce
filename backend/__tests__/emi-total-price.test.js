import { describe, it, expect } from "@jest/globals";
import { calculateEmi, DEFAULT_EMI_CONFIG } from "../app/utils/financeCalculator.js";
import { buildQuotationMessage } from "../app/services/finance/emiService.js";

// Everything here is counted in whole paise, separately from the calculator's own rounding.
const p = (n) => Math.round(Number(n) * 100);
const cfg = (over = {}) => ({ ...DEFAULT_EMI_CONFIG, ...over });
const now = new Date("2026-12-31T06:00:00Z");

describe("total price on EMI = down payment + every EMI = price + interest + finance charge", () => {
  it("the two screens the client sent (Rs 23,500 mobile, 2 months)", () => {
    const a = calculateEmi({ price: 23500, downPayment: 9400, months: 2, config: cfg(), now });
    expect([a.financeAmount, a.interest, a.fileCharge, a.totalPayable, a.totalPrice]).toEqual([14100, 1410, 1500, 17010, 26410]);
    expect(a.schedule.map((s) => s.amount)).toEqual([8505, 8505]);

    const b = calculateEmi({ price: 23500, downPayment: 9580, months: 2, config: cfg(), now });
    expect([b.financeAmount, b.interest, b.fileCharge, b.totalPayable, b.totalPrice]).toEqual([13920, 1392, 1500, 16812, 26392]);
  });

  it("holds to the paisa for many prices, down payments, durations, rates and both interest types", () => {
    const prices = [5999, 8499.5, 13999, 23500, 23999, 33999.99, 54999, 129900];
    const shares = [0, 0.3, 0.4, 0.4077, 0.75];
    let checked = 0;
    for (const interestType of ["flat", "reducing"]) {
      for (const interestRatePerMonth of [0, 1.5, 5, 6]) {
        for (const price of prices) {
          for (const share of shares) {
            const downPayment = Math.floor(price * share);
            for (const months of DEFAULT_EMI_CONFIG.tenures) {
              const r = calculateEmi({ price, downPayment, months, config: cfg({ interestType, interestRatePerMonth }), now });
              const emis = r.schedule.reduce((sum, s) => sum + p(s.amount), 0);
              const tag = [interestType, interestRatePerMonth, price, downPayment, months].join("/");
              expect([tag, p(r.totalPrice)]).toEqual([tag, p(r.downPayment) + emis]);
              expect([tag, p(r.totalPrice)]).toEqual([tag, p(r.price) + p(r.interest) + p(r.fileCharge)]);
              expect([tag, r.schedule.every((s) => s.amount > 0)]).toEqual([tag, true]);
              checked += 1;
            }
          }
        }
      }
    }
    expect(checked).toBe(3200);
  });
});

describe("one finance charge: what the customer is shown", () => {
  // Client's example: Rs 18,000 mobile, Rs 8,000 paid now, Rs 10,000 financed for 4 months.
  const run = (over) => calculateEmi({ price: 18000, downPayment: 8000, months: 4, config: cfg(over), now });

  it("10,000 for 4 months with the default 5% and slab charge", () => {
    const flat = run({ interestType: "flat" });
    expect([flat.totalPayable, flat.monthlyEmi, flat.totalPrice]).toEqual([13500, 3375, 21500]); // 10,000 + 2,000 + 1,500
    const reducing = run({ interestType: "reducing" });
    expect(reducing.schedule.map((s) => s.amount)).toEqual([3375, 3250, 3125, 3000]); // 10,000 + 1,250 + 1,500
  });

  it("with the slab charge set to 0 only the 5% is charged, and with no charge at all it is loan / months", () => {
    const noSlab = { fileChargeSlabs: [{ upTo: null, fileCharge: 0 }] };
    expect([run(noSlab).totalPayable, run(noSlab).monthlyEmi]).toEqual([12000, 3000]);
    const free = run({ ...noSlab, interestRatePerMonth: 0 });
    expect([free.totalPayable, free.monthlyEmi]).toEqual([10000, 2500]);
  });

  it("the WhatsApp message has one finance charge line and no interest line", () => {
    for (const interestType of ["flat", "reducing"]) {
      const result = run({ interestType });
      const message = buildQuotationMessage({
        quoteId: "FQ-TEST",
        customer: { name: "Test", phone: "9999999999" },
        product: { name: "Phone" },
        result,
      });
      const total = interestType === "flat" ? "3,500.00" : "2,750.00";
      expect(message).toMatch(new RegExp(`^Finance charge: .*${total}$`, "m"));
      expect(message.match(/Finance charge/g)).toHaveLength(1);
      expect(message).not.toMatch(/interest/i);
    }
  });
});

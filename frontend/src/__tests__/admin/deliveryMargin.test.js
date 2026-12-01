import {
  customerChargeAt,
  describeCustomerCharge,
  describeRiderPay,
  marginRows,
  marginVerdict,
  riderPayAt,
} from "../../modules/admin/utils/deliveryMargin.js";
// the SERVER's own formulas: the Fees page must show exactly what checkout will charge and pay
import { calculateCustomerDeliveryCharge } from "../../../../backend/app/services/finance/deliveryChargeService.js";
import { calculateRiderEarning } from "../../../../backend/app/services/finance/riderEarningService.js";

// the live settings from the screenshot: customer 4 km / 24 / 6 per km, rider 4 km / 25 / 5 per km
const live = {
  customerPricingType: "distance",
  customerBaseDistance: 4,
  customerBaseCharge: 24,
  customerExtraPerKm: 6,
  customerFixedCharge: 30,
  riderEarningType: "distance",
  riderBaseDistance: 4,
  riderBaseEarning: 25,
  riderExtraPerKm: 5,
  riderFixedEarning: 20,
};

describe("the Fees page uses the same formulas as checkout", () => {
  const distances = [0.3, 1, 2, 3.9, 4, 4.01, 4.2, 5, 5.5, 7, 10, 15, 24.9];
  const configs = [
    live,
    { ...live, customerPricingType: "fixed", riderEarningType: "fixed" },
    { ...live, customerBaseDistance: 2.5, customerBaseCharge: 40, customerExtraPerKm: 8, riderBaseDistance: 3, riderBaseEarning: 20, riderExtraPerKm: 4 },
  ];
  it.each(configs.map((c, i) => [i, c]))("config #%i matches the server for every distance", (_i, cfg) => {
    for (const km of distances) {
      expect(customerChargeAt(cfg, km)).toBe(calculateCustomerDeliveryCharge({ distanceKm: km, settings: cfg }));
      expect(riderPayAt(cfg, km)).toBe(calculateRiderEarning({ distanceKm: km, settings: cfg }));
    }
  });
});

describe("marginRows / marginVerdict", () => {
  it("the live settings: at 5 km both are 30 (you keep 0), and below 5 km you lose 1", () => {
    const rows = Object.fromEntries(marginRows(live).map((r) => [r.km, r]));
    expect(rows[5]).toMatchObject({ customer: 30, rider: 30, keep: 0 });
    expect(rows[1]).toMatchObject({ customer: 24, rider: 25, keep: -1 });
    expect(rows[4]).toMatchObject({ customer: 24, rider: 25, keep: -1 });
    expect(rows[6]).toMatchObject({ customer: 36, rider: 35, keep: 1 });
    expect(rows[10]).toMatchObject({ customer: 60, rider: 55, keep: 5 });
  });

  it("warns, in plain words, when the rider earns more than the customer pays", () => {
    const v = marginVerdict(live);
    expect(v.level).toBe("loss");
    expect(v.message).toMatch(/rider earns MORE than the customer pays/);
    expect(v.message).toMatch(/1 to 4 km/);
    expect(v.message).toMatch(/lose ₹1/);
  });

  it("says when you keep nothing from delivery", () => {
    const v = marginVerdict({ ...live, customerBaseCharge: 25 }); // 25 vs 25 at the start, then +6 vs +5
    expect(v.level).toBe("none");
    expect(v.message).toMatch(/keep ₹0/);
  });

  it("is happy when you keep something at every distance", () => {
    const v = marginVerdict({ ...live, riderBaseEarning: 18, riderExtraPerKm: 4 });
    expect(v.level).toBe("ok");
    expect(v.rows.every((r) => r.keep > 0)).toBe(true);
  });

  it("fixed prices: a fixed customer charge below the fixed rider pay is a loss on every delivery", () => {
    const v = marginVerdict({ customerPricingType: "fixed", customerFixedCharge: 20, riderEarningType: "fixed", riderFixedEarning: 25 });
    expect(v.level).toBe("loss");
    expect(v.rows.every((r) => r.keep === -5)).toBe(true);
  });

  it("a sensible fixed setup is fine", () => {
    expect(marginVerdict({ customerPricingType: "fixed", customerFixedCharge: 30, riderEarningType: "fixed", riderFixedEarning: 20 }).level).toBe("ok");
  });
});

describe("plain-language examples", () => {
  it("customer: starting charge plus a worked example", () => {
    expect(describeCustomerCharge(live)).toBe("Up to 4 km the customer pays ₹24. Example: for 7 km he pays ₹24 + 3 km × ₹6 = ₹42.");
    expect(describeCustomerCharge({ customerPricingType: "fixed", customerFixedCharge: 30 })).toBe(
      "Every order pays ₹30 for delivery, near or far.",
    );
  });
  it("rider: starting pay plus a worked example", () => {
    expect(describeRiderPay(live)).toBe("Up to 4 km the rider earns ₹25. Example: for 7 km he earns ₹25 + 3 km × ₹5 = ₹40.");
    expect(describeRiderPay({ riderEarningType: "fixed", riderFixedEarning: 20 })).toBe(
      "The rider earns ₹20 for every delivery, near or far.",
    );
  });
});

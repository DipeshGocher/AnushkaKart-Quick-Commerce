import { buildOrderMoneySplit, joinAddressParts } from "../../modules/admin/utils/orderMoney.js";

// The live test order: product 1000 + delivery 30, admin keeps 10%, seller earns 900, the rider is paid 20.
const order = (over = {}) => ({
  status: "delivered",
  paymentMode: "ONLINE",
  fulfillmentType: "LOCAL",
  pricing: { subtotal: 1000, deliveryFee: 30, total: 1030 },
  paymentBreakdown: {
    productSubtotal: 1000,
    deliveryFeeCharged: 30,
    grossTotal: 1030,
    grandTotal: 1030,
    adminProductCommissionTotal: 100,
    sellerPayoutTotal: 900,
    riderPayoutTotal: 20,
  },
  settlementStatus: { sellerPayout: "HOLD" },
  financeFlags: { sellerPayoutHeld: true },
  ...over,
});

describe("joinAddressParts (the delivery address was printed twice)", () => {
  it("does not repeat the city / state / pincode / landmark the street address already has", () => {
    const text = joinAddressParts({
      address: "Bhanwar kuwa sqaure, Bhanwar Kuwa, Near khalsa dhaba, Indore, Madhya Pradesh, 452001",
      landmark: "Near khalsa dhaba",
      city: "Indore",
      state: "Madhya Pradesh",
      pincode: "452001",
    });
    expect(text).toBe("Bhanwar kuwa sqaure, Bhanwar Kuwa, Near khalsa dhaba, Indore, Madhya Pradesh, 452001");
  });

  it("adds the parts that are missing from the street address", () => {
    expect(joinAddressParts({ address: "12 MG Road", city: "Indore", state: "Madhya Pradesh", pincode: "452001" })).toBe(
      "12 MG Road, Indore, Madhya Pradesh, 452001",
    );
  });

  it("copes with empty input", () => {
    expect(joinAddressParts({})).toBe("");
    expect(joinAddressParts(null)).toBe("");
    expect(joinAddressParts({ address: "  ", city: null })).toBe("");
  });
});

describe("buildOrderMoneySplit", () => {
  it("customer pays 1030, seller earns 900 (commission 100 = 10%), platform keeps 110 (100 + 30 - rider 20)", () => {
    const m = buildOrderMoneySplit(order());
    expect(m.customerTotal).toBe(1030);
    expect(m.productAmount).toBe(1000);
    expect(m.deliveryFee).toBe(30);
    expect(m.commission).toBe(100);
    expect(m.commissionPercent).toBe(10);
    expect(m.sellerEarning).toBe(900);
    expect(m.deliveryCost).toBe(20);
    expect(m.deliveryCostLabel).toBe("Rider earns");
    expect(m.platformNet).toBe(110);
    expect(m.platformNetEstimated).toBe(true); // not booked yet
  });

  it("everything adds up: customer paid = seller + platform + rider", () => {
    const m = buildOrderMoneySplit(order());
    expect(m.sellerEarning + m.platformNet + m.deliveryCost).toBe(m.customerTotal);
  });

  it("uses the exact figure once the platform's earning has been booked", () => {
    const m = buildOrderMoneySplit(order({ platformEarning: { net: 108.5 } }));
    expect(m.platformNet).toBe(108.5);
    expect(m.platformNetEstimated).toBe(false);
  });

  it("says why the seller's money has not moved yet", () => {
    expect(buildOrderMoneySplit(order()).sellerPayoutNote).toMatch(/on hold/i);
    expect(buildOrderMoneySplit(order({ financeFlags: {}, settlementStatus: { sellerPayout: "COMPLETED" } })).sellerPayoutNote).toMatch(/balance/i);
    expect(buildOrderMoneySplit(order({ status: "out_for_delivery" })).sellerPayoutNote).toMatch(/after the order is delivered/i);
  });

  it("a cancelled order earns and keeps nothing", () => {
    const m = buildOrderMoneySplit(order({ status: "cancelled" }));
    expect(m.sellerEarning).toBe(0);
    expect(m.platformNet).toBe(0);
    expect(m.sellerPayoutNote).toMatch(/cancelled/i);
  });

  it("a coupon is a cost for the platform, not for the seller", () => {
    const m = buildOrderMoneySplit(
      order({
        paymentBreakdown: {
          productSubtotal: 1000, deliveryFeeCharged: 30, discountTotal: 50, grossTotal: 980, grandTotal: 980,
          adminProductCommissionTotal: 100, sellerPayoutTotal: 900, riderPayoutTotal: 20,
        },
      }),
    );
    expect(m.customerTotal).toBe(980);
    expect(m.sellerEarning).toBe(900);
    expect(m.platformNet).toBe(60); // 100 + 30 - 20 - 50
  });

  it("a courier order shows the freight, and says when it is only an estimate", () => {
    const known = buildOrderMoneySplit(order({ fulfillmentType: "SHIPROCKET", shiprocket: { freightCharge: 25 } }));
    expect(known.deliveryCostLabel).toBe("Courier freight");
    expect(known.deliveryCost).toBe(25);
    expect(known.deliveryCostEstimated).toBe(false);
    const guessed = buildOrderMoneySplit(order({ fulfillmentType: "SHIPROCKET" }));
    expect(guessed.deliveryCostEstimated).toBe(true);
  });

  it("flags Cash on Delivery", () => {
    expect(buildOrderMoneySplit(order({ paymentMode: "COD" })).isCod).toBe(true);
    expect(buildOrderMoneySplit(order()).isCod).toBe(false);
  });

  it("an old order without a breakdown falls back to the legacy pricing and is marked", () => {
    const m = buildOrderMoneySplit({ status: "delivered", pricing: { subtotal: 500, deliveryFee: 30, total: 530 } });
    expect(m.hasBreakdown).toBe(false);
    expect(m.productAmount).toBe(500);
    expect(m.deliveryFee).toBe(30);
  });
});

import { describeDistance } from "../../modules/admin/utils/orderMoney.js";

describe("describeDistance (where the delivery distance came from)", () => {
  const withSource = (distanceSource, km = 5, extra = {}) => ({
    fulfillmentType: "LOCAL",
    paymentBreakdown: { distanceKmActual: km, distanceSource },
    ...extra,
  });

  it("a measured distance is shown as a measurement", () => {
    expect(describeDistance(withSource("route", 4.6))).toEqual({ km: 4.6, text: "measured on the road", estimated: false, recorded: true });
  });

  it("every fallback is flagged as an estimate, with the reason in plain words", () => {
    const reasons = {
      no_customer_location: /no map location/,
      no_store_location: /no map pin/,
      route_unavailable: /could not be measured/,
      too_far_capped: /more than 25 km/,
    };
    for (const [source, pattern] of Object.entries(reasons)) {
      const d = describeDistance(withSource(source));
      expect(d.estimated).toBe(true);
      expect(d.text).toMatch(pattern);
    }
  });

  it("an older order without a source says it was not recorded", () => {
    expect(describeDistance({ fulfillmentType: "LOCAL", paymentBreakdown: { distanceKmActual: 5 } })).toMatchObject({ recorded: false });
  });

  it("a courier order has no rider distance", () => {
    expect(describeDistance(withSource("courier", 0, { fulfillmentType: "SHIPROCKET" }))).toBeNull();
  });

  it("is part of the money split", () => {
    const m = buildOrderMoneySplit({ ...order(), paymentBreakdown: { ...order().paymentBreakdown, distanceKmActual: 4.6, distanceSource: "route" } });
    expect(m.distance.km).toBe(4.6);
  });
});

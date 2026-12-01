import { buildSellerOrderBreakdown, formatRupees } from "../../modules/seller/components/orders/sellerOrderBreakdown.js";

// The order from the live test: product 1000, delivery 30, admin keeps 10%, seller gets 900.
const liveOrder = (over = {}) => ({
  status: "delivered",
  total: 1030,
  pricing: { subtotal: 1000, deliveryFee: 30, total: 1030 },
  paymentBreakdown: {
    productSubtotal: 1000,
    deliveryFeeCharged: 30,
    handlingFeeCharged: 0,
    grossTotal: 1030,
    grandTotal: 1030,
    adminProductCommissionTotal: 100,
    sellerPayoutTotal: 900,
  },
  financeFlags: { sellerPayoutHeld: true },
  ...over,
});

describe("seller order breakdown", () => {
  it("shows product 1000, delivery 30, commission 100 (10%), seller gets 900", () => {
    const b = buildSellerOrderBreakdown(liveOrder());
    expect(b.productAmount).toBe(1000);
    expect(b.deliveryFee).toBe(30);
    expect(b.handlingFee).toBe(0);
    expect(b.customerTotal).toBe(1030);
    expect(b.commission).toBe(100);
    expect(b.commissionPercent).toBe(10);
    expect(b.sellerEarning).toBe(900);
    expect(b.showEarning).toBe(true);
  });

  it("the customer rows add up to the total and the earning is product minus commission", () => {
    const b = buildSellerOrderBreakdown(liveOrder());
    expect(b.productAmount + b.deliveryFee + b.handlingFee + b.codFee + b.gst - b.discount).toBe(b.customerTotal);
    expect(b.productAmount - b.commission).toBe(b.sellerEarning);
  });

  it("never folds the handling fee into the product amount (the old 1020 / 10 bug)", () => {
    const b = buildSellerOrderBreakdown(
      liveOrder({
        paymentBreakdown: {
          productSubtotal: 1000, deliveryFeeCharged: 10, handlingFeeCharged: 20,
          grossTotal: 1030, grandTotal: 1030, adminProductCommissionTotal: 100, sellerPayoutTotal: 900,
        },
        pricing: { total: 1030 }, // no subtotal / deliveryFee on the legacy field
      }),
    );
    expect(b.productAmount).toBe(1000);
    expect(b.deliveryFee).toBe(10);
    expect(b.handlingFee).toBe(20);
    expect(b.customerTotal).toBe(1030);
    expect(b.sellerEarning).toBe(900);
  });

  it("a coupon discount is shown but does not change what the seller gets", () => {
    const b = buildSellerOrderBreakdown(
      liveOrder({
        paymentBreakdown: {
          productSubtotal: 1000, deliveryFeeCharged: 30, discountTotal: 50, grossTotal: 980, grandTotal: 980,
          adminProductCommissionTotal: 100, sellerPayoutTotal: 900,
        },
      }),
    );
    expect(b.discount).toBe(50);
    expect(b.customerTotal).toBe(980);
    expect(b.sellerEarning).toBe(900);
  });

  it("flags money that is still on hold, and clears the flag after release", () => {
    expect(buildSellerOrderBreakdown(liveOrder()).payoutHeld).toBe(true);
    expect(buildSellerOrderBreakdown(liveOrder({ financeFlags: { sellerPayoutHeld: false } })).payoutHeld).toBe(false);
    expect(buildSellerOrderBreakdown(liveOrder({ financeFlags: {}, settlementStatus: { sellerPayout: "HOLD" } })).payoutHeld).toBe(true);
  });

  it("hides the earning card for cancelled orders", () => {
    expect(buildSellerOrderBreakdown(liveOrder({ status: "cancelled" })).showEarning).toBe(false);
  });

  it("falls back to the legacy pricing for an old order that has no breakdown", () => {
    const b = buildSellerOrderBreakdown({ status: "delivered", total: 530, pricing: { subtotal: 500, deliveryFee: 30, total: 530 } });
    expect(b.productAmount).toBe(500);
    expect(b.deliveryFee).toBe(30);
    expect(b.customerTotal).toBe(530);
    expect(b.showEarning).toBe(false);
  });

  it("formats rupees with 2 decimals", () => {
    expect(formatRupees(1030)).toBe("₹1,030.00");
    expect(formatRupees(undefined)).toBe("₹0.00");
  });
});

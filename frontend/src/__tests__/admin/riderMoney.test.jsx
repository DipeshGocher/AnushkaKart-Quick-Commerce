import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RiderMoney from "../../modules/admin/components/riders/RiderMoney";

const html = (money, props) => renderToStaticMarkup(<RiderMoney money={money} {...props} />);

describe("admin All Drivers: a rider's money", () => {
  it("shows cash in hand, withdrawable and total earned with rupee signs", () => {
    const out = html({ cashInHand: 1000, withdrawable: 30, totalEarned: 60, withdrawalPending: 0 });
    expect(out).toContain("Cash in hand");
    expect(out).toContain("Withdrawable");
    expect(out).toContain("Total earned");
    expect(out).toMatch(/data-testid="money-cash"[^>]*>₹1,000</);
    expect(out).toMatch(/data-testid="money-withdrawable"[^>]*>₹30</);
    expect(out).toMatch(/data-testid="money-earned"[^>]*>₹60</);
  });

  it("a rider holding cash is marked (amber, 'to hand over')", () => {
    const out = html({ cashInHand: 500 });
    expect(out).toContain("to hand over");
    expect(out).toContain("bg-amber-50");
  });

  it("a rider with no cash is not marked", () => {
    const out = html({ cashInHand: 0, withdrawable: 0, totalEarned: 0 });
    expect(out).not.toContain("to hand over");
    expect(out).not.toContain("bg-amber-50");
  });

  it("a requested withdrawal is mentioned", () => {
    expect(html({ withdrawable: 30, withdrawalPending: 20 })).toContain("₹20 requested");
  });

  it("missing money shows zeros, never blank or NaN", () => {
    for (const m of [undefined, null, {}]) {
      const out = html(m);
      expect(out).toContain("₹0");
      expect(out).not.toContain("NaN");
      expect(out).not.toContain("undefined");
    }
  });
});

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SellerMoney, { sellerRequestCheck } from "../../modules/admin/components/sellers/SellerMoney";

const money = (over = {}) => ({ withdrawable: 0, onHold: 900, owedNow: 900, withdrawn: 900, requested: 0, releasedTotal: 900, earnedTotal: 1800, exceedsReleased: false, ...over });
const html = (props) => renderToStaticMarkup(<SellerMoney {...props} />);

describe("admin: money to pay a seller, in plain words", () => {
  it("table cell: the total, and how much of it can be taken now", () => {
    const out = html({ money: money({ withdrawable: 400, onHold: 900, owedNow: 1300 }), variant: "compact" });
    expect(out).toMatch(/data-testid="owed-now"[^>]*>₹1,300</);
    expect(out).toContain("₹400 can be taken now, ₹900 on hold");
  });

  it("table cell with nothing to pay says so (greyed), never blank or NaN", () => {
    const out = html({ money: undefined, variant: "compact" });
    expect(out).toContain("₹0");
    expect(out).toContain("Nothing to pay");
    expect(out).not.toContain("NaN");
    expect(out).toContain("text-slate-400");
  });

  it("detail box: exactly three numbers, with plain labels", () => {
    const out = html({ money: money({ withdrawable: 400, onHold: 900, owedNow: 1300 }), variant: "full" });
    expect(out).toContain("Total to pay him");
    expect(out).toContain("He can take now");
    expect(out).toContain("On hold (return period)");
    expect(out).toMatch(/data-testid="money-owed"[^>]*>₹1,300</);
    expect(out).toMatch(/data-testid="money-withdrawable"[^>]*>₹400</);
    expect(out).toMatch(/data-testid="money-hold"[^>]*>₹900</);
    // none of the old technical wording
    for (const word of ["released", "Earned (delivered)", "withdrawable + on hold"]) expect(out).not.toContain(word);
  });

  it("one line of history, only when there is something to say", () => {
    expect(html({ money: money({ withdrawn: 900, requested: 0 }), variant: "full" })).toContain("Already paid to bank: ₹900");
    const both = html({ money: money({ withdrawn: 900, requested: 500 }), variant: "full" });
    expect(both).toContain("Already paid to bank: ₹900");
    expect(both).toContain("Waiting for your approval: ₹500");
    expect(html({ money: money({ withdrawn: 0, requested: 0 }), variant: "full" })).not.toContain("money-history");
  });

  it("the verdict is shown only when asked for", () => {
    expect(html({ money: money(), variant: "full" })).not.toContain("seller-request-check");
    expect(html({ money: money(), variant: "full", showCheck: true })).toContain("seller-request-check");
  });
});

describe("sellerRequestCheck: one short sentence", () => {
  it("a correct request says so, with its amount", () => {
    const c = sellerRequestCheck(money(), 500);
    expect(c.ok).toBe(true);
    expect(c.text).toBe("This request for ₹500 is correct. He is not asking for more than he has earned.");
  });

  it("a correct request without an amount still reads well", () => {
    expect(sellerRequestCheck(money()).text).toBe("This request is correct. He is not asking for more than he has earned.");
  });

  it("asking for too much: a clear warning, no accounting words", () => {
    const c = sellerRequestCheck(money({ exceedsReleased: true }), 400);
    expect(c.ok).toBe(false);
    expect(c.text).toBe("Check this request. He is asking for more money than he is allowed to withdraw so far.");
  });

  it("no data: no verdict", () => {
    expect(sellerRequestCheck(null)).toBeNull();
    expect(sellerRequestCheck(undefined)).toBeNull();
  });
});

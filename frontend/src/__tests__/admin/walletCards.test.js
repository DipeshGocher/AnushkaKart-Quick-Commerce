import { walletCards } from "../../modules/admin/utils/walletCards";

// the numbers of the customer's test: sellers 900 on hold, riders 0, platform holds 1100, our earning 200
const overview = { platformHolds: 1100, owedToSellers: 900, sellerOnHold: 900, owedToRiders: 0, riderCash: 0, courierCash: 0, ourEarning: 200, ourEarningCashPending: 0 };
const byId = (cards) => Object.fromEntries(cards.map((c) => [c.id, c]));

describe("admin Wallet cards: who is owed what", () => {
  it("five cards, sellers and riders each have their own", () => {
    const cards = walletCards(overview);
    expect(cards.map((c) => c.id)).toEqual(["platform-holds", "owed-sellers", "owed-riders", "rider-cash", "our-earning"]);
    expect(cards.map((c) => c.label)).toEqual(["Money with Platform", "Owed to Sellers", "Owed to Riders", "Cash with Riders", "Our Earning"]);
  });

  it("every card has its own colour", () => {
    const tones = walletCards(overview).map((c) => c.tone);
    expect(new Set(tones).size).toBe(5);
  });

  it("the customer's numbers", () => {
    const c = byId(walletCards(overview));
    expect(c["platform-holds"].value).toBe("₹1,100");
    expect(c["owed-sellers"].value).toBe("₹900");
    expect(c["owed-riders"].value).toBe("₹0");
    expect(c["rider-cash"].value).toBe("₹0");
    expect(c["our-earning"].value).toBe("₹200");
  });

  it("sellers: says how much they can ask for now and how much is on hold", () => {
    expect(byId(walletCards(overview))["owed-sellers"].description).toBe("₹0 they can ask for now. ₹900 is on hold until the return period ends.");
    expect(byId(walletCards({ ...overview, owedToSellers: 1300, sellerOnHold: 900 }))["owed-sellers"].description).toBe("₹400 they can ask for now. ₹900 is on hold until the return period ends.");
    expect(byId(walletCards({ ...overview, owedToSellers: 500, sellerOnHold: 0 }))["owed-sellers"].description).toBe("₹500 they can ask for now.");
  });

  it("nothing owed: plain sentences", () => {
    const c = byId(walletCards({ ...overview, owedToSellers: 0, sellerOnHold: 0, owedToRiders: 0 }));
    expect(c["owed-sellers"].description).toBe("Nothing to pay sellers.");
    expect(c["owed-riders"].description).toBe("Nothing to pay riders.");
  });

  it("riders owed: says whose money it is", () => {
    const c = byId(walletCards({ ...overview, owedToRiders: 30 }));
    expect(c["owed-riders"].value).toBe("₹30");
    expect(c["owed-riders"].description).toBe("The riders' own earnings we still have to pay.");
  });

  it("an on-hold amount larger than what is owed is never shown as more than owed", () => {
    const c = byId(walletCards({ ...overview, owedToSellers: 500, sellerOnHold: 900 }));
    expect(c["owed-sellers"].description).toBe("₹0 they can ask for now. ₹500 is on hold until the return period ends.");
  });

  it("cash with riders and courier cash", () => {
    expect(byId(walletCards({ ...overview, riderCash: 1000 }))["rider-cash"].description).toBe("Customer cash the riders must hand over to us.");
    expect(byId(walletCards(overview))["rider-cash"].description).toBe("All clear. No cash pending.");
    expect(byId(walletCards({ ...overview, courierCash: 250 }))["rider-cash"].description).toContain("₹250 more is with the courier (Shiprocket).");
  });

  it("our earning mentions cash still with riders only when there is some", () => {
    expect(byId(walletCards(overview))["our-earning"].description).toBe("After rider / courier cost and coupons.");
    expect(byId(walletCards({ ...overview, ourEarningCashPending: 100 }))["our-earning"].description).toContain("₹100 of it is still cash with riders");
  });

  it("an empty or missing answer shows zeros, never NaN", () => {
    for (const input of [undefined, null, {}]) {
      for (const card of walletCards(input)) {
        expect(card.value).toBe("₹0");
        expect(card.description).not.toContain("NaN");
      }
    }
  });

  it("the money cards link to where the admin acts", () => {
    const c = byId(walletCards(overview));
    expect(c["owed-sellers"].actionPath).toBe("/admin/withdrawals");
    expect(c["owed-riders"].actionPath).toBe("/admin/withdrawals");
    expect(c["rider-cash"].actionPath).toBe("/admin/cash-collection");
  });
});

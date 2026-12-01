import { earningMoneyState } from "../../modules/seller/components/orders/earningMoneyState";

describe("seller Earnings row: what happened to an order's money after the hold", () => {
  it("withdrawn and paid: says Sent to Bank, never 'not sent to bank yet'", () => {
    const s = earningMoneyState({ amount: 900, bankState: "sent", paidToBank: 900 });
    expect(s.badge).toBe("Sent to Bank");
    expect(s.note).toBe("Paid to your bank / UPI");
    expect(s.note).not.toMatch(/not sent/i);
  });

  it("partly paid: says how much", () => {
    const s = earningMoneyState({ amount: 900, bankState: "partial", paidToBank: 300 });
    expect(s.badge).toBe("Partly Sent to Bank");
    expect(s.note).toContain("₹300");
    expect(s.note).toContain("₹900");
  });

  it("a withdrawal waiting for approval", () => {
    expect(earningMoneyState({ amount: 900, bankState: "requested" })).toEqual({ badge: "Withdrawal Requested", note: "Waiting for admin approval" });
  });

  it("nothing withdrawn (or an old server answer without the field): in the balance, ready to withdraw", () => {
    for (const row of [{ amount: 900, bankState: "balance" }, { amount: 900 }, undefined, null]) {
      const s = earningMoneyState(row);
      expect(s.badge).toBe("Moved to Balance");
      expect(s.note).toMatch(/Withdraw it from Money Request/);
    }
  });
});

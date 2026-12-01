import { allocateWithdrawalsToRows } from "../app/services/seller/earningsAllocation.js";

// rows are NEWEST first, like the earnings list
const order = (id, amount, status = "Settled", type = "Order Payment") => ({ id, type, status, amount });
const states = (rows) => Object.fromEntries(rows.filter((r) => r.type === "Order Payment").map((r) => [r.id, r.bankState]));

describe("allocateWithdrawalsToRows: which orders' money has reached the bank (oldest first)", () => {
  it("no withdrawal: everything is still in the balance", () => {
    const rows = allocateWithdrawalsToRows([order("B", 900), order("A", 900)], 0, 0);
    expect(states(rows)).toEqual({ A: "balance", B: "balance" });
  });

  it("the customer's case: 900 withdrawn and paid, two orders moved to balance -> the OLDER one is sent, the newer is not", () => {
    const rows = allocateWithdrawalsToRows([order("NEW", 900), order("OLD", 900)], 900, 0);
    expect(states(rows)).toEqual({ OLD: "sent", NEW: "balance" });
    expect(rows.find((r) => r.id === "OLD").paidToBank).toBe(900);
  });

  it("a part-withdrawal covers an order only partly", () => {
    const rows = allocateWithdrawalsToRows([order("NEW", 900), order("OLD", 900)], 1200, 0);
    expect(states(rows)).toEqual({ OLD: "sent", NEW: "partial" });
    expect(rows.find((r) => r.id === "NEW").paidToBank).toBe(300);
  });

  it("a withdrawal waiting for approval is shown as requested, after the money already sent", () => {
    const rows = allocateWithdrawalsToRows([order("C", 500), order("B", 500), order("A", 500)], 500, 500);
    expect(states(rows)).toEqual({ A: "sent", B: "requested", C: "balance" });
  });

  it("orders still on hold, cancelled orders and withdrawal rows take no part", () => {
    const rows = allocateWithdrawalsToRows(
      [order("HOLD", 900, "On Hold"), order("CAN", 900, "Cancelled"), { id: "W", type: "Withdrawal", status: "Settled", amount: -900 }, order("OK", 900)],
      900,
      0,
    );
    expect(rows.find((r) => r.id === "OK").bankState).toBe("sent");
    expect(rows.find((r) => r.id === "HOLD").bankState).toBeUndefined();
    expect(rows.find((r) => r.id === "CAN").bankState).toBeUndefined();
    expect(rows.find((r) => r.id === "W").bankState).toBeUndefined();
  });

  it("withdrawn more than the listed orders (older money): everything listed is sent, nothing negative", () => {
    const rows = allocateWithdrawalsToRows([order("A", 900)], 5000, 0);
    expect(rows[0]).toMatchObject({ bankState: "sent", paidToBank: 900, withdrawalRequested: 0 });
  });

  it("junk numbers do not crash", () => {
    const rows = allocateWithdrawalsToRows([order("A", 900)], undefined, "x");
    expect(rows[0].bankState).toBe("balance");
  });
});

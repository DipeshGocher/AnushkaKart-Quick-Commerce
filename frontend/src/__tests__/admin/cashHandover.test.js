import { handoverState, cashHistoryItemLabel, ridersWaitingForApproval } from "../../modules/admin/utils/cashHandover";

describe("Collect Cash: approve only what the rider submitted", () => {
  it("a submitted slip: the admin can approve exactly that amount", () => {
    const s = handoverState({ currentCash: 1000, pendingHandover: { amount: 1000, reference: "DEP-1083" } });
    expect(s).toMatchObject({ kind: "waiting", canApprove: true, amount: 1000, reference: "DEP-1083" });
    expect(s.buttonLabel).toBe("Approve ₹1,000");
  });

  it("cash in hand but no slip: nothing to approve, the rider must submit first", () => {
    const s = handoverState({ currentCash: 1000, pendingHandover: null });
    expect(s).toMatchObject({ kind: "not_submitted", canApprove: false });
    expect(s.buttonLabel).toBe("Not submitted yet");
  });

  it("no cash and no slip: nothing due", () => {
    expect(handoverState({ currentCash: 0 })).toMatchObject({ kind: "none", canApprove: false, buttonLabel: "No cash due" });
    expect(handoverState(undefined)).toMatchObject({ kind: "none", canApprove: false });
  });

  it("reads the slip from the rider details summary too", () => {
    expect(handoverState({ summary: { pendingHandover: { amount: 400, reference: "DEP-1" } }, currentCash: 400 }).canApprove).toBe(true);
  });

  it("a slip of zero is not something to approve", () => {
    expect(handoverState({ currentCash: 0, pendingHandover: { amount: 0 } }).canApprove).toBe(false);
  });

  it("the history says Waiting approval for a submitted slip, never Admin Settle", () => {
    expect(cashHistoryItemLabel({ type: "Cash Settlement", status: "Pending" })).toEqual({ label: "Waiting approval", tone: "amber", sign: "" });
    expect(cashHistoryItemLabel({ type: "Cash Settlement", status: "Processing" }).label).toBe("Waiting approval");
    expect(cashHistoryItemLabel({ type: "Cash Settlement", status: "Failed" })).toEqual({ label: "Rejected", tone: "rose", sign: "" });
    expect(cashHistoryItemLabel({ type: "Cash Settlement", status: "Settled" })).toEqual({ label: "Admin Settle", tone: "blue", sign: "-" });
    expect(cashHistoryItemLabel({ type: "Cash Collection", status: "Settled" })).toEqual({ label: "Cash Collected", tone: "green", sign: "+" });
  });

  it("bulk approve lists only riders with a submitted slip", () => {
    const riders = [
      { id: "a", currentCash: 500, pendingHandover: { amount: 500 } },
      { id: "b", currentCash: 700, pendingHandover: null },
      { id: "c", currentCash: 0 },
    ];
    expect(ridersWaitingForApproval(riders).map((r) => r.id)).toEqual(["a"]);
    expect(ridersWaitingForApproval(undefined)).toEqual([]);
  });
});

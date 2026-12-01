/**
 * Collect Cash: what the admin may do with a rider's cash.
 *
 * The rider SUBMITS his cash from his app (a handover slip, e.g. DEP-1083). The cash is only received once the admin
 * APPROVES that slip, so:
 *   slip waiting      -> "Approve" (and "Reject")
 *   cash, no slip     -> nothing to approve yet: the rider must submit it first
 *   no cash           -> nothing due
 */
export function handoverState(rider) {
  const slip = rider?.pendingHandover || rider?.summary?.pendingHandover || null;
  const amount = Number(slip?.amount) || 0;
  const cash = Number(rider?.currentCash) || 0;
  if (slip && amount > 0) {
    return { kind: "waiting", canApprove: true, amount, reference: slip.reference || "", buttonLabel: `Approve ₹${amount.toLocaleString("en-IN")}` };
  }
  if (cash > 0) {
    return { kind: "not_submitted", canApprove: false, amount: 0, reference: "", buttonLabel: "Not submitted yet" };
  }
  return { kind: "none", canApprove: false, amount: 0, reference: "", buttonLabel: "No cash due" };
}

/** Badge text and colour for one line of a rider's cash history. */
export function cashHistoryItemLabel(item) {
  const status = String(item?.status || "").toLowerCase();
  if (item?.type !== "Cash Settlement") return { label: "Cash Collected", tone: "green", sign: "+" };
  if (status === "pending" || status === "processing") return { label: "Waiting approval", tone: "amber", sign: "" };
  if (status === "failed" || status === "cancelled") return { label: "Rejected", tone: "rose", sign: "" };
  return { label: "Admin Settle", tone: "blue", sign: "-" };
}

/** Riders the admin can approve right now (the ones with a submitted slip). */
export function ridersWaitingForApproval(riders) {
  return (Array.isArray(riders) ? riders : []).filter((r) => handoverState(r).canApprove);
}

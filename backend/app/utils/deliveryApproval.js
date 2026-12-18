/**
 * Admin approval of a delivery partner (same idea as the seller's applicationStatus).
 *  - "pending":  applied, waiting for the admin. Cannot log in.
 *  - "approved": the admin approved. Can log in (unless isActive is false = blocked by the admin).
 *  - "rejected": the admin rejected the application. Cannot log in; sees the rejection message.
 * Riders created before the field existed have no applicationStatus: isVerified true means approved.
 */
export const effectiveApplicationStatus = (rider) => {
  const s = rider?.applicationStatus;
  if (s === "pending" || s === "approved" || s === "rejected") return s;
  return rider?.isVerified ? "approved" : "pending";
};

export const PENDING_MESSAGE = "Your application is waiting for admin approval. You can log in after the admin approves it.";
export const REJECTED_MESSAGE = "Admin has rejected your application. Please contact support.";

/** null when the rider may log in, else { message, applicationStatus } to refuse with 403. */
export const approvalBlock = (rider) => {
  const status = effectiveApplicationStatus(rider);
  if (status === "approved" && rider?.isVerified === true) return null;
  if (status === "rejected") {
    const reason = String(rider?.rejectionReason || "").trim();
    return { applicationStatus: "rejected", message: reason ? `${REJECTED_MESSAGE} Reason: ${reason}` : REJECTED_MESSAGE };
  }
  return { applicationStatus: "pending", message: PENDING_MESSAGE };
};

import mongoose from "mongoose";

/**
 * Every UTR (payment reference number) a customer has ever given for a QR / UPI payment.
 *
 * One payment can be claimed ONCE. The unique index on `utr` is what makes it safe even when two requests
 * arrive at the same moment (the order documents alone cannot guarantee that: sibling orders of one checkout
 * share the same UTR, so Order.utrNumber cannot be unique).
 *
 * A claim is never removed when an order is rejected, cancelled or refunded: that UTR was already "spent" once.
 * `claimKey` says who owns it: the checkout (`G:<checkoutGroupId>`) or the single order (`O:<order _id>`).
 * `P:<random>` is a short-lived placeholder while an order is being placed together with its UTR.
 */
const utrClaimSchema = new mongoose.Schema(
  {
    utr: { type: String, required: true, unique: true, trim: true },
    claimKey: { type: String, required: true, index: true },
    orderId: { type: String, default: null },
    customer: { type: mongoose.Schema.Types.ObjectId, default: null },
    source: { type: String, enum: ["customer", "admin", "placement"], default: "customer" },
  },
  { timestamps: true },
);

export default mongoose.models?.UtrClaim || mongoose.model("UtrClaim", utrClaimSchema);

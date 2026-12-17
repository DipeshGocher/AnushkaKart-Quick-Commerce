const money = (n) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

/**
 * What to tell the seller about an order whose money has left the return-window hold.
 * The server works out `bankState` by applying withdrawals to the oldest orders first:
 *   sent       all of this order's money was withdrawn and paid to the bank / UPI
 *   partial    part of it was paid to the bank, the rest is still in the balance
 *   requested  a withdrawal that covers it is waiting for approval
 *   balance    nothing withdrawn yet: it sits in the balance, ready to withdraw
 */
export function earningMoneyState(row) {
  const amount = Number(row?.amount) || 0;
  switch (row?.bankState) {
    case "sent":
      return { badge: "Sent to Bank", note: "Paid to your bank / UPI" };
    case "partial":
      return { badge: "Partly Sent to Bank", note: `₹${money(row.paidToBank)} of ₹${money(amount)} paid to your bank / UPI` };
    case "requested":
      return { badge: "Withdrawal Requested", note: "Waiting for admin approval" };
    default:
      return { badge: "Moved to Balance", note: "In your balance. Withdraw it from Money Request" };
  }
}

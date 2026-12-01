import { roundCurrency } from "../../utils/money.js";

/**
 * Tell each "moved to balance" order row what became of its money.
 *
 * A withdrawal is taken from the seller's WHOLE balance, it is not tied to one order, so an order row cannot know
 * by itself whether "its" money has gone to the bank. We apply withdrawals to the oldest orders first (first in,
 * first out) and set, per row:
 *   paidToBank           how much of the row's amount is covered by withdrawals already sent to the bank
 *   withdrawalRequested  how much is covered by withdrawals still waiting for approval
 *   bankState            "sent" | "partial" | "requested" | "balance" (still in the balance, nothing withdrawn)
 *
 * @param {Array<object>} rows ledger rows, NEWEST first (as the earnings list is built)
 * @param {number} sentTotal    total of withdrawals already paid out (Settled)
 * @param {number} requestedTotal total of withdrawals waiting for approval (Pending / Processing)
 * @returns {Array<object>} the same rows
 */
export function allocateWithdrawalsToRows(rows, sentTotal = 0, requestedTotal = 0) {
  let sentLeft = roundCurrency(Math.max(0, Number(sentTotal) || 0));
  let requestedLeft = roundCurrency(Math.max(0, Number(requestedTotal) || 0));

  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (row.type !== "Order Payment" || row.status !== "Settled") continue;
    const amount = roundCurrency(Math.max(0, Number(row.amount) || 0));

    const sent = Math.min(amount, sentLeft);
    sentLeft = roundCurrency(sentLeft - sent);
    const requested = Math.min(roundCurrency(amount - sent), requestedLeft);
    requestedLeft = roundCurrency(requestedLeft - requested);

    row.paidToBank = roundCurrency(sent);
    row.withdrawalRequested = roundCurrency(requested);
    if (amount > 0 && sent >= amount) row.bankState = "sent";
    else if (sent > 0) row.bankState = "partial";
    else if (requested > 0) row.bankState = "requested";
    else row.bankState = "balance";
  }
  return rows;
}

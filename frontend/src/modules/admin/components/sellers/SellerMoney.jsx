import React from "react";

const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/**
 * Is a seller's money request correct? One short sentence for the admin.
 *
 * Wrong only when the seller has asked for (or been paid) more in total than the money he is allowed to
 * withdraw so far: that is the money of delivered orders whose return period is over (`releasedTotal`).
 *
 * @param {object} money the seller's numbers from the server
 * @param {number} [requestAmount] the amount of the request being looked at
 * @returns {null | { ok: boolean, text: string }}
 */
export function sellerRequestCheck(money, requestAmount) {
  if (!money) return null;
  if (money.exceedsReleased) {
    return { ok: false, text: "Check this request. He is asking for more money than he is allowed to withdraw so far." };
  }
  const asked = Number(requestAmount) > 0 ? ` for ${rupees(requestAmount)}` : "";
  return { ok: true, text: `This request${asked} is correct. He is not asking for more than he has earned.` };
}

/**
 * What we have to pay a seller, in plain words.
 *   compact: a table cell: the total, and how much of it he can take now
 *   full:    a detail box: three numbers, one line of history, and (when asked) whether the request is correct
 */
const SellerMoney = ({ money, variant = "full", showCheck = false, requestAmount }) => {
  const m = money || {};

  if (variant === "compact") {
    return (
      <div data-testid="seller-owed-compact">
        <p data-testid="owed-now" className={`text-sm font-black ${Number(m.owedNow) > 0 ? "text-slate-900" : "text-slate-400"}`}>{rupees(m.owedNow)}</p>
        <p className="text-[10px] font-semibold text-slate-400 mt-0.5">
          {Number(m.owedNow) > 0
            ? `${rupees(m.withdrawable)} can be taken now, ${rupees(m.onHold)} on hold`
            : "Nothing to pay"}
        </p>
      </div>
    );
  }

  const check = showCheck ? sellerRequestCheck(money, requestAmount) : null;
  const paidLine = [
    Number(m.withdrawn) > 0 ? `Already paid to bank: ${rupees(m.withdrawn)}` : null,
    Number(m.requested) > 0 ? `Waiting for your approval: ${rupees(m.requested)}` : null,
  ].filter(Boolean);

  return (
    <div data-testid="seller-money-full">
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3 rounded-2xl bg-slate-900 text-white">
          <p className="text-[10px] font-bold text-slate-300 leading-tight mb-1.5">Total to pay him</p>
          <p data-testid="money-owed" className="text-base font-black">{rupees(m.owedNow)}</p>
        </div>
        <div className="p-3 rounded-2xl bg-emerald-50">
          <p className="text-[10px] font-bold text-emerald-700 leading-tight mb-1.5">He can take now</p>
          <p data-testid="money-withdrawable" className="text-base font-black text-emerald-800">{rupees(m.withdrawable)}</p>
        </div>
        <div className="p-3 rounded-2xl bg-amber-50">
          <p className="text-[10px] font-bold text-amber-700 leading-tight mb-1.5">On hold (return period)</p>
          <p data-testid="money-hold" className="text-base font-black text-amber-800">{rupees(m.onHold)}</p>
        </div>
      </div>

      {paidLine.length > 0 && (
        <p data-testid="money-history" className="mt-2 text-[11px] font-semibold text-slate-500">{paidLine.join("  ·  ")}</p>
      )}

      {check && (
        <p
          data-testid="seller-request-check"
          className={`mt-3 text-xs font-bold leading-relaxed px-3 py-2 rounded-xl ${check.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
        >
          {check.ok ? "✓ " : "⚠ "}
          {check.text}
        </p>
      )}
    </div>
  );
};

export default SellerMoney;

import React from "react";

const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

/**
 * A rider's money, as the admin needs it:
 *   Cash in hand   customer cash he still has to hand over to you (orange when he holds some)
 *   Withdrawable   his own balance he can withdraw
 *   Total earned   all he has earned (for a cash order his pay is kept from the cash, so it is counted here too)
 */
const RiderMoney = ({ money, compact = false }) => {
  const m = money || {};
  const hasCash = Number(m.cashInHand) > 0;
  return (
    <div className={compact ? "grid grid-cols-3 gap-2" : "grid grid-cols-1 sm:grid-cols-3 gap-3"} data-testid="rider-money">
      <div className={`p-3 rounded-2xl ${hasCash ? "bg-amber-50 ring-1 ring-amber-200" : "bg-slate-50"}`}>
        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1.5">Cash in hand</p>
        <p data-testid="money-cash" className={`text-xs font-black ${hasCash ? "text-amber-700" : "text-slate-900"}`}>{rupees(m.cashInHand)}</p>
        {hasCash && <p className="text-[8px] font-bold text-amber-600 mt-0.5">to hand over</p>}
      </div>
      <div className="p-3 rounded-2xl bg-slate-50">
        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1.5">Withdrawable</p>
        <p data-testid="money-withdrawable" className="text-xs font-black text-slate-900">{rupees(m.withdrawable)}</p>
        {Number(m.withdrawalPending) > 0 && <p className="text-[8px] font-bold text-sky-600 mt-0.5">{rupees(m.withdrawalPending)} requested</p>}
      </div>
      <div className="p-3 rounded-2xl bg-slate-50">
        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1.5">Total earned</p>
        <p data-testid="money-earned" className="text-xs font-black text-slate-900">{rupees(m.totalEarned)}</p>
      </div>
    </div>
  );
};

export default RiderMoney;

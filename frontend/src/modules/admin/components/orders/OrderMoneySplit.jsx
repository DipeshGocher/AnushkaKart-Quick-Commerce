import Card from '@shared/components/ui/Card';
import { IndianRupee } from 'lucide-react';
import { buildOrderMoneySplit } from '../../utils/orderMoney';

const money = (n) =>
    `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const Row = ({ label, value, tone = 'text-slate-700', strong = false, note }) => (
    <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
            <span className={`text-xs ${strong ? 'font-black text-slate-900' : 'font-bold text-slate-500'}`}>{label}</span>
            {note && <p className="text-[10px] text-slate-400 font-semibold mt-0.5">{note}</p>}
        </div>
        <span className={`text-sm ${strong ? 'font-black' : 'font-bold'} ${tone} whitespace-nowrap`}>{value}</span>
    </div>
);

/** Who gets what from this order: the customer's payment, the seller's earning, and what the platform keeps. */
const OrderMoneySplit = ({ order }) => {
    const m = buildOrderMoneySplit(order);
    if (!m.hasBreakdown) return null;

    return (
        <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-2xl overflow-hidden" data-testid="order-money-split">
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-brand-600" />
                <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Money split: who gets what</h4>
            </div>

            <div className="p-5 space-y-5">
                <div className="space-y-2">
                    <Row label="Customer paid" value={money(m.customerTotal)} strong tone="text-slate-900" />
                    {m.distance && m.distance.recorded && (
                        <p className={`text-[10px] font-semibold ${m.distance.estimated ? 'text-amber-700' : 'text-slate-500'}`}>
                            Delivery distance used: {m.distance.km} km, {m.distance.text}.
                            {m.distance.estimated ? " The delivery charge and the rider's pay were worked out from this estimate." : ''}
                        </p>
                    )}
                    <p className="text-[10px] text-slate-400 font-semibold">
                        Product {money(m.productAmount)} + delivery {money(m.deliveryFee)}
                        {m.handlingFee > 0 ? ` + handling ${money(m.handlingFee)}` : ''}
                        {m.codFee > 0 ? ` + COD charge ${money(m.codFee)}` : ''}
                        {m.gst > 0 ? ` + GST ${money(m.gst)}` : ''}
                        {m.discount > 0 ? ` - discount ${money(m.discount)}` : ''}
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
                        <p className="text-[10px] font-black text-emerald-800 uppercase tracking-widest">Seller</p>
                        <Row label="Product amount" value={money(m.productAmount)} />
                        <Row
                            label={`Admin commission${m.commissionPercent > 0 ? ` (${m.commissionPercent}%)` : ''}`}
                            value={`- ${money(m.commission)}`}
                            tone="text-rose-600"
                        />
                        <div className="h-px bg-emerald-200" />
                        <Row label="Seller earns" value={money(m.sellerEarning)} strong tone="text-emerald-700" />
                        <p className="text-[10px] text-slate-500 font-semibold">{m.sellerPayoutNote}</p>
                    </div>

                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2.5">
                        <p className="text-[10px] font-black text-indigo-800 uppercase tracking-widest">Platform (admin)</p>
                        <Row label="Commission" value={`+ ${money(m.commission)}`} tone="text-emerald-700" />
                        <Row label="Delivery fee" value={`+ ${money(m.deliveryFee)}`} tone="text-emerald-700" />
                        {m.handlingFee > 0 && <Row label="Handling fee" value={`+ ${money(m.handlingFee)}`} tone="text-emerald-700" />}
                        {m.codFee > 0 && <Row label="COD charge" value={`+ ${money(m.codFee)}`} tone="text-emerald-700" />}
                        <Row
                            label={m.deliveryCostLabel}
                            value={`- ${money(m.deliveryCost)}`}
                            tone="text-rose-600"
                            note={m.deliveryCostEstimated ? 'Estimate, the real courier charge is not known yet' : undefined}
                        />
                        {m.discount > 0 && <Row label="Coupon paid by platform" value={`- ${money(m.discount)}`} tone="text-rose-600" />}
                        <div className="h-px bg-indigo-200" />
                        <Row label="Platform keeps" value={money(m.platformNet)} strong tone="text-indigo-700" />
                        {m.platformNetEstimated && (
                            <p className="text-[10px] text-slate-500 font-semibold">
                                {m.cancelled
                                    ? 'The order was cancelled, so nothing is kept.'
                                    : 'Estimate until the order is delivered and settled.'}
                            </p>
                        )}
                    </div>
                </div>

                {m.isCod && (
                    <p className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                        Cash on Delivery: the rider collects the customer's cash and hands it over to the admin (see Collect Cash).
                    </p>
                )}
            </div>
        </Card>
    );
};

export default OrderMoneySplit;

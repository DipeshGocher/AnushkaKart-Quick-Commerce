// Fees & Charges: what the customer pays for delivery, what the rider earns, and what is left for the admin
import React, { useState, useEffect, useMemo } from 'react';
import Card from '@shared/components/ui/Card';
import {
    RotateCcw,
    Save,
    Info,
    Truck,
    Bike,
    AlertTriangle,
    CheckCircle2,
    Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@shared/components/ui/Toast';
import { adminApi } from '../services/adminApi';
import {
    describeCustomerCharge,
    describeRiderPay,
    marginVerdict,
} from '../utils/deliveryMargin';

/** One box to fill in: what it is called, whether it must be filled, and an easy sentence about it. */
const Field = ({ label, help, value, onChange, step, unit }) => (
    <div className="space-y-2">
        <div className="flex items-center gap-2">
            <label className="text-xs font-black text-slate-700">{label}</label>
            <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-50 text-rose-600">Required</span>
        </div>
        <div className="relative">
            {unit === '₹' && <span className="absolute left-5 top-1/2 -translate-y-1/2 text-sm font-black text-slate-400">₹</span>}
            <input
                type="number"
                min="0"
                step={step}
                value={value}
                onChange={onChange}
                className={cn(
                    "w-full py-4 bg-slate-50 border-none rounded-2xl text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-brand-200",
                    unit === '₹' ? 'pl-10 pr-5' : 'px-5'
                )}
            />
            {unit === 'km' && <span className="absolute right-5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">km</span>}
        </div>
        <p className="text-[11px] font-medium text-slate-500 leading-relaxed">{help}</p>
    </div>
);

const ModeSwitch = ({ value, onChange, fixedLabel, distanceLabel }) => (
    <div className="flex bg-slate-100 p-1 rounded-xl shrink-0">
        {[
            ['fixed', fixedLabel],
            ['distance', distanceLabel],
        ].map(([key, label]) => (
            <button
                key={key}
                type="button"
                onClick={() => onChange(key)}
                className={cn(
                    "px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all",
                    value === key ? "bg-slate-900 text-white shadow-md" : "text-slate-500 hover:text-slate-900"
                )}
            >{label}</button>
        ))}
    </div>
);

const Example = ({ children, tone = 'text-brand-600' }) => (
    <div className="mt-8 p-4 rounded-2xl bg-slate-50 ring-1 ring-slate-100 flex items-start gap-3">
        <div className={cn("p-2 bg-white rounded-xl shadow-xs shrink-0", tone)}>
            <Info className="h-4 w-4" />
        </div>
        <p className="text-xs font-bold text-slate-800 leading-relaxed pt-1">{children}</p>
    </div>
);

const BillingCharges = () => {
    const { showToast } = useToast();
    const [isSaving, setIsSaving] = useState(false);

    const [config, setConfig] = useState({
        handlingFeeStrategy: "highest_category_fee",
        // Customer
        customerPricingType: 'distance',
        customerFixedCharge: 30,
        customerBaseDistance: 4,
        customerBaseCharge: 30,
        customerExtraPerKm: 10,
        // Rider
        riderEarningType: 'distance',
        riderFixedEarning: 20,
        riderBaseDistance: 4,
        riderBaseEarning: 25,
        riderExtraPerKm: 5,
    });

    useEffect(() => {
        const fetchSettings = async () => {
            try {
                const deliveryRes = await adminApi.getDeliveryFinanceSettings();

                if (deliveryRes.data?.success && deliveryRes.data.result) {
                    const s = deliveryRes.data.result;
                    setConfig((prev) => ({
                        ...prev,
                        handlingFeeStrategy: s.handlingFeeStrategy ?? prev.handlingFeeStrategy,
                        // Customer
                        customerPricingType: s.customerPricingType || 'distance',
                        customerFixedCharge: s.customerFixedCharge ?? prev.customerFixedCharge,
                        customerBaseDistance: s.customerBaseDistance ?? prev.customerBaseDistance,
                        customerBaseCharge: s.customerBaseCharge ?? prev.customerBaseCharge,
                        customerExtraPerKm: s.customerExtraPerKm ?? prev.customerExtraPerKm,
                        // Rider
                        riderEarningType: s.riderEarningType || 'distance',
                        riderFixedEarning: s.riderFixedEarning ?? prev.riderFixedEarning,
                        riderBaseDistance: s.riderBaseDistance ?? prev.riderBaseDistance,
                        riderBaseEarning: s.riderBaseEarning ?? prev.riderBaseEarning,
                        riderExtraPerKm: s.riderExtraPerKm ?? prev.riderExtraPerKm,
                    }));
                }
            } catch (error) {
                console.error('Failed to load settings', error);
            }
        };
        fetchSettings();
    }, []);

    const verdict = useMemo(() => marginVerdict(config), [config]);

    const handleSave = async () => {
        try {
            setIsSaving(true);
            await adminApi.updateDeliveryFinanceSettings({
                handlingFeeStrategy: config.handlingFeeStrategy,
                customerPricingType: config.customerPricingType,
                customerFixedCharge: config.customerFixedCharge,
                customerBaseDistance: config.customerBaseDistance,
                customerBaseCharge: config.customerBaseCharge,
                customerExtraPerKm: config.customerExtraPerKm,
                riderEarningType: config.riderEarningType,
                riderFixedEarning: config.riderFixedEarning,
                riderBaseDistance: config.riderBaseDistance,
                riderBaseEarning: config.riderBaseEarning,
                riderExtraPerKm: config.riderExtraPerKm,
            });

            showToast(
                verdict.level === 'loss'
                    ? 'Saved. Please note: on some distances you lose money on delivery (see "What you keep").'
                    : 'Delivery fees saved',
                verdict.level === 'loss' ? 'warning' : 'success'
            );
        } catch (error) {
            console.error('Failed to update fees settings', error);
            showToast('Failed to update fees settings', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleInputChange = (field, value) => {
        setConfig(prev => ({ ...prev, [field]: parseFloat(value) || 0 }));
    };
    const field = (name) => (e) => handleInputChange(name, e.target.value);

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-12">
            {/* Header Section */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 px-1">
                <div>
                    <h1 className="admin-h1 flex items-center gap-3">
                        Fees & Charges
                        <div className="p-2 bg-red-100 rounded-xl">
                            <RotateCcw className="h-5 w-5 text-red-600" />
                        </div>
                    </h1>
                    <p className="admin-description mt-1">
                        Choose what the customer pays for delivery and what the rider earns for it. Free delivery is given with a Coupon.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={handleSave}
                        disabled={isSaving}
                        className={cn(
                            "flex items-center gap-2 px-6 py-3 bg-black  text-primary-foreground rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-xl shadow-brand-100 active:scale-95",
                            isSaving ? "opacity-70 cursor-wait" : "hover:bg-brand-700"
                        )}
                    >
                        {isSaving ? (
                            <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            <Save className="h-4 w-4" />
                        )}
                        {isSaving ? 'Saving...' : 'Save Changes'}
                    </button>
                </div>
            </div>

            <div className="max-w-4xl mx-auto text-left">
                <div className="space-y-8">

                    {/* How it works */}
                    <div className="p-5 rounded-3xl bg-brand-50/60 ring-1 ring-brand-100 text-xs font-semibold text-slate-700 leading-relaxed">
                        <p className="font-black text-slate-900 mb-1">How delivery money works</p>
                        <p>1. The <b>customer</b> pays a delivery charge at checkout. 2. The <b>rider</b> is paid for the same delivery. 3. What is <b>left over is yours</b>. Fill in the two cards below, then check the third card to see how much you keep.</p>
                    </div>

                    {/* Customer Delivery Fee Settings */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-[32px] overflow-hidden">
                        <div className="p-6 border-b border-slate-50 bg-slate-50/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                                <h3 className="text-sm font-black text-slate-900 flex items-center gap-3">
                                    <Truck className="h-4 w-4 text-brand-500" />
                                    1. What the customer pays for delivery
                                </h3>
                                <p className="text-[11px] font-medium text-slate-500 mt-1">Shown to the customer at checkout, for orders delivered by your own riders.</p>
                            </div>
                            <ModeSwitch
                                value={config.customerPricingType}
                                onChange={(v) => setConfig(prev => ({ ...prev, customerPricingType: v }))}
                                fixedLabel="Same for every order"
                                distanceLabel="By distance"
                            />
                        </div>
                        <div className="p-8">
                            {config.customerPricingType === 'distance' ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <Field
                                        label="Starting distance"
                                        unit="km"
                                        step="0.1"
                                        value={config.customerBaseDistance}
                                        onChange={field('customerBaseDistance')}
                                        help="Up to this distance the customer pays only the starting charge. For example 4."
                                    />
                                    <Field
                                        label="Starting charge"
                                        unit="₹"
                                        value={config.customerBaseCharge}
                                        onChange={field('customerBaseCharge')}
                                        help="What the customer pays for a delivery within the starting distance. For example 30."
                                    />
                                    <Field
                                        label="Extra charge for every km after that"
                                        unit="₹"
                                        value={config.customerExtraPerKm}
                                        onChange={field('customerExtraPerKm')}
                                        help="Added for each extra km. A part of a km counts as a full km. For example 6."
                                    />
                                </div>
                            ) : (
                                <div className="max-w-md">
                                    <Field
                                        label="Delivery charge"
                                        unit="₹"
                                        value={config.customerFixedCharge}
                                        onChange={field('customerFixedCharge')}
                                        help="The customer pays this amount on every order, whether the delivery is near or far."
                                    />
                                </div>
                            )}
                            <Example>{describeCustomerCharge(config)}</Example>
                        </div>
                    </Card>

                    {/* Delivery Boy Earning Settings */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-[32px] overflow-hidden">
                        <div className="p-6 border-b border-slate-50 bg-slate-50/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                                <h3 className="text-sm font-black text-slate-900 flex items-center gap-3">
                                    <Bike className="h-4 w-4 text-emerald-500" />
                                    2. What the rider earns for a delivery
                                </h3>
                                <p className="text-[11px] font-medium text-slate-500 mt-1">Paid to the rider for each delivery. It comes out of the delivery charge the customer paid.</p>
                            </div>
                            <ModeSwitch
                                value={config.riderEarningType}
                                onChange={(v) => setConfig(prev => ({ ...prev, riderEarningType: v }))}
                                fixedLabel="Same for every delivery"
                                distanceLabel="By distance"
                            />
                        </div>
                        <div className="p-8">
                            {config.riderEarningType === 'distance' ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <Field
                                        label="Starting distance"
                                        unit="km"
                                        step="0.1"
                                        value={config.riderBaseDistance}
                                        onChange={field('riderBaseDistance')}
                                        help="Up to this distance the rider earns only the starting pay. For example 4."
                                    />
                                    <Field
                                        label="Starting pay"
                                        unit="₹"
                                        value={config.riderBaseEarning}
                                        onChange={field('riderBaseEarning')}
                                        help="What the rider earns for a delivery within the starting distance. Keep it LOWER than the customer's starting charge, or you lose money."
                                    />
                                    <Field
                                        label="Extra pay for every km after that"
                                        unit="₹"
                                        value={config.riderExtraPerKm}
                                        onChange={field('riderExtraPerKm')}
                                        help="Added for each extra km. A part of a km counts as a full km. Keep it lower than the customer's extra charge."
                                    />
                                </div>
                            ) : (
                                <div className="max-w-md">
                                    <Field
                                        label="Rider pay"
                                        unit="₹"
                                        value={config.riderFixedEarning}
                                        onChange={field('riderFixedEarning')}
                                        help="The rider earns this amount for every delivery, near or far."
                                    />
                                </div>
                            )}
                            <Example tone="text-emerald-600">{describeRiderPay(config)}</Example>
                        </div>
                    </Card>

                    {/* What the admin keeps */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-[32px] overflow-hidden" data-testid="delivery-margin">
                        <div className="p-6 border-b border-slate-50 bg-slate-50/30">
                            <h3 className="text-sm font-black text-slate-900 flex items-center gap-3">
                                <Wallet className="h-4 w-4 text-indigo-500" />
                                3. What you keep from delivery
                            </h3>
                            <p className="text-[11px] font-medium text-slate-500 mt-1">Customer's charge minus the rider's pay, worked out from the two cards above. Nothing to fill in here.</p>
                        </div>
                        <div className="p-8 space-y-6">
                            <div
                                data-testid="delivery-margin-verdict"
                                className={cn(
                                    "p-4 rounded-2xl flex items-start gap-3 text-xs font-bold leading-relaxed",
                                    verdict.level === 'loss' && "bg-rose-50 text-rose-800 ring-1 ring-rose-200",
                                    verdict.level === 'none' && "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
                                    verdict.level === 'ok' && "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                                )}
                            >
                                {verdict.level === 'ok'
                                    ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                                    : <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />}
                                <p>{verdict.message}</p>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead>
                                        <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                                            <th className="py-3 pr-4">Delivery distance</th>
                                            <th className="py-3 pr-4">Customer pays</th>
                                            <th className="py-3 pr-4">Rider earns</th>
                                            <th className="py-3 text-right">You keep</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                        {verdict.rows.map((row) => (
                                            <tr key={row.km} data-testid="delivery-margin-row">
                                                <td className="py-3 pr-4 text-xs font-bold text-slate-700">{row.km} km</td>
                                                <td className="py-3 pr-4 text-xs font-bold text-slate-700">₹{row.customer}</td>
                                                <td className="py-3 pr-4 text-xs font-bold text-slate-700">₹{row.rider}</td>
                                                <td className={cn(
                                                    "py-3 text-right text-sm font-black",
                                                    row.keep < 0 && "text-rose-600",
                                                    row.keep === 0 && "text-amber-600",
                                                    row.keep > 0 && "text-emerald-600"
                                                )}>
                                                    {row.keep < 0 ? `-₹${Math.abs(row.keep)}` : `₹${row.keep}`}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <p className="text-[11px] font-medium text-slate-500 leading-relaxed">
                                Your commission on the products and the handling fee (set per category) are extra income and are not counted here.
                            </p>
                        </div>
                    </Card>

                </div>
            </div>
        </div>
    );
};

export default BillingCharges;

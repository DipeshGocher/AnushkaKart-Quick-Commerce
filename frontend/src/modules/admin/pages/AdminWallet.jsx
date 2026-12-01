import React, { useState, useEffect, useCallback } from 'react';
import { Landmark, Store, Bike, CircleDollarSign, TrendingUp, RotateCw, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { adminApi } from "../services/adminApi";
import { toast } from "sonner";
import { walletCards } from '../utils/walletCards';

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const EMPTY = { platformHolds: 0, owedToPartners: 0, owedToSellers: 0, owedToRiders: 0, sellerOnHold: 0, riderCash: 0, courierCash: 0, ourEarning: 0, ourEarningCashPending: 0 };

// one colour for each card (full class names, so Tailwind keeps them)
const TONES = {
    blue:   { card: 'bg-blue-50 ring-blue-200',       iconBox: 'bg-blue-100',    icon: 'text-blue-600',    value: 'text-blue-900',    label: 'text-blue-700',    text: 'text-blue-700/80',    line: 'border-blue-100',    link: 'text-blue-700' },
    green:  { card: 'bg-emerald-50 ring-emerald-200', iconBox: 'bg-emerald-100', icon: 'text-emerald-600', value: 'text-emerald-900', label: 'text-emerald-700', text: 'text-emerald-700/80', line: 'border-emerald-100', link: 'text-emerald-700' },
    pink:   { card: 'bg-pink-50 ring-pink-200',       iconBox: 'bg-pink-100',    icon: 'text-pink-600',    value: 'text-pink-900',    label: 'text-pink-700',    text: 'text-pink-700/80',    line: 'border-pink-100',    link: 'text-pink-700' },
    amber:  { card: 'bg-amber-50 ring-amber-200',     iconBox: 'bg-amber-100',   icon: 'text-amber-600',   value: 'text-amber-900',   label: 'text-amber-700',   text: 'text-amber-700/80',   line: 'border-amber-100',   link: 'text-amber-700' },
    purple: { card: 'bg-purple-50 ring-purple-200',   iconBox: 'bg-purple-100',  icon: 'text-purple-600',  value: 'text-purple-900',  label: 'text-purple-700',  text: 'text-purple-700/80',  line: 'border-purple-100',  link: 'text-purple-700' },
};
const ICONS = { 'platform-holds': Landmark, 'owed-sellers': Store, 'owed-riders': Bike, 'rider-cash': CircleDollarSign, 'our-earning': TrendingUp };

/**
 * Admin Wallet: five plain numbers, one colour each.
 *  Money with the platform | Owed to sellers | Owed to riders | Cash the riders hold | What the platform really earned
 */
const AdminWallet = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState(EMPTY);

    const load = useCallback(async () => {
        try {
            setLoading(true);
            const res = await adminApi.getFinanceSummary();
            setOverview({ ...EMPTY, ...(res?.data?.result?.overview || {}) });
        } catch (error) {
            console.error("Admin Wallet Fetch Error:", error);
            toast.error("Could not load the wallet numbers");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const cards = walletCards(overview);

    return (
        <div className="ds-section-spacing animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="ds-h1">Wallet</h1>
                    <p className="ds-description mt-1">Where the money stands right now.</p>
                </div>
                <button
                    type="button"
                    onClick={load}
                    disabled={loading}
                    className="flex items-center gap-2 px-4 py-2.5 bg-white ring-1 ring-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50 transition-all shadow-sm disabled:opacity-50 self-start"
                >
                    <RotateCw className={cn("h-4 w-4", loading && "animate-spin")} />
                    REFRESH
                </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4" data-testid="wallet-numbers">
                {cards.map((card, idx) => {
                    const tone = TONES[card.tone] || TONES.blue;
                    const Icon = ICONS[card.id] || Landmark;
                    return (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.05 }}
                        key={card.id}
                    >
                        <div className={cn("p-5 rounded-2xl shadow-sm ring-1 flex flex-col justify-between h-full", tone.card)} data-testid={`wallet-card-${card.id}`} data-tone={card.tone}>
                            <div>
                                <div className="flex justify-between items-center mb-3">
                                    <div className={cn("p-2.5 rounded-xl", tone.iconBox)}>
                                        <Icon className={cn("h-5 w-5", tone.icon)} strokeWidth={2.5} />
                                    </div>
                                </div>
                                <p className={cn("text-xs font-black mb-1", tone.label)}>{card.label}</p>
                                <h3 className={cn("text-2xl font-black tracking-tight", tone.value)} data-testid={`wallet-value-${card.id}`}>{card.value}</h3>
                            </div>
                            <div className={cn("pt-3 border-t mt-4 flex flex-col gap-2", tone.line)}>
                                <p className={cn("text-[11px] font-semibold leading-snug", tone.text)}>{card.description}</p>
                                {card.actionText && card.actionPath && (
                                    <button
                                        type="button"
                                        onClick={() => navigate(card.actionPath)}
                                        className={cn("text-[10px] font-black hover:underline self-start flex items-center gap-0.5", tone.link)}
                                    >
                                        {card.actionText}
                                        <ChevronRight className="h-3 w-3" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </motion.div>
                    );
                })}
            </div>
        </div>
    );
};

export default AdminWallet;

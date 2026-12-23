import React from "react";
import {
  RotateCcw,
  Banknote,
  ShieldCheck,
  Award,
  Zap,
  Truck,
  Ban,
  Clock,
  Plus,
  Trash2,
  Sparkles,
  Info,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import ThemedSelect from "@shared/components/ThemedSelect";

// A badge is only a symbol. The name of the symbol is its heading (the customer sees the symbol and this heading).
export const TRUST_BADGE_ICON_OPTIONS = [
  { value: "return", label: "Easy Return", icon: RotateCcw },
  { value: "cod", label: "Cash on Delivery", icon: Banknote },
  { value: "warranty", label: "Warranty", icon: ShieldCheck },
  { value: "quality", label: "Quality Assured", icon: Award },
  { value: "delivery", label: "Express Delivery", icon: Zap },
  { value: "truck", label: "Doorstep Delivery", icon: Truck },
  { value: "ban", label: "Non-Returnable", icon: Ban },
  { value: "clock", label: "Timely Support", icon: Clock },
];

/** The heading a symbol carries (what the customer reads under it). */
export const headingOfSymbol = (iconValue) => TRUST_BADGE_ICON_OPTIONS.find((o) => o.value === iconValue)?.label || "";

export const TRUST_BADGE_PRESETS = [
  {
    name: "Grocery",
    badges: [
      { icon: "quality" },
      { icon: "cod" },
      { icon: "return" },
    ],
  },
  {
    name: "Electronics",
    badges: [
      { icon: "return" },
      { icon: "cod" },
      { icon: "warranty" },
    ],
  },
  {
    name: "Medicine",
    badges: [
      { icon: "warranty" },
      { icon: "cod" },
      { icon: "delivery" },
    ],
  },
  {
    name: "Fashion",
    badges: [
      { icon: "return" },
      { icon: "cod" },
      { icon: "quality" },
    ],
  },
];

export const getBadgeIconComponent = (iconValue) => {
  const found = TRUST_BADGE_ICON_OPTIONS.find((opt) => opt.value === iconValue);
  return found ? found.icon : ShieldCheck;
};

const TrustBadgesManager = ({
  value = [],
  onChange,
  maxBadges = 3,
}) => {
  const badges = Array.isArray(value) ? value : [];

  const handleAdd = () => {
    if (badges.length >= maxBadges) return;
    // the first symbol that is not used yet
    const free = TRUST_BADGE_ICON_OPTIONS.find((o) => !badges.some((b) => b?.icon === o.value)) || TRUST_BADGE_ICON_OPTIONS[0];
    onChange([...badges.map(symbolOnly), symbolOnly({ icon: free.value })]);
  };

  // A badge is only a symbol; its heading is the name of the symbol (saved with it, so the shop pages need no change).
  // Older badges that carry their own heading or a "small text" are tidied to this on the next edit.
  const symbolOnly = (b) => {
    const icon = TRUST_BADGE_ICON_OPTIONS.some((o) => o.value === b?.icon) ? b.icon : "return";
    return { icon, title: headingOfSymbol(icon) };
  };

  const handleUpdate = (index, icon) => {
    onChange(badges.map((b, i) => (i === index ? symbolOnly({ icon }) : symbolOnly(b))));
  };

  const handleRemove = (index) => {
    const updated = badges.filter((_, i) => i !== index);
    onChange(updated);
  };

  const applyPreset = (presetBadges) => {
    onChange(presetBadges.slice(0, maxBadges).map(symbolOnly));
  };

  return (
    <div className="space-y-3.5 p-3.5 sm:p-4 rounded-2xl bg-slate-50/80 border border-slate-200/90 shadow-2xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-extrabold text-gray-900">Promise badges on the product page</span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-tight",
                badges.length === maxBadges
                  ? "bg-amber-100 text-amber-800 border border-amber-200"
                  : "bg-blue-100 text-blue-800 border border-blue-200"
              )}
            >
              {badges.length} of {maxBadges} added
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Choose the symbols (like &quot;Cash on Delivery&quot;). They show on every product in this category, each with its name under it. You can add up to {maxBadges}.
          </p>
        </div>

        {/* Quick Presets */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight flex items-center gap-1 mr-1">
            <Sparkles className="w-3 h-3 text-amber-500" /> Quick fill:
          </span>
          {TRUST_BADGE_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => applyPreset(preset.badges)}
              className="px-2.5 py-1 text-[10.5px] font-bold rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs transition-all active:scale-95 cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* Badges List */}
      <div className="space-y-2.5">
        {badges.length === 0 ? (
          <div className="p-4 rounded-xl bg-white border border-dashed border-slate-300 text-center">
            <Info className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
            <p className="text-xs font-semibold text-slate-600">
              No badges added yet.
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Tap a quick-fill button above, or add your own below. If you leave this empty, standard badges are shown.
            </p>
          </div>
        ) : (
          badges.map((badge, idx) => {
            const IconComp = getBadgeIconComponent(badge.icon);
            return (
              <div
                key={idx}
                className="p-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs space-y-2.5 relative group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                      <IconComp size={15} strokeWidth={2.3} />
                    </div>
                    <span className="text-sm font-bold text-slate-800">
                      {headingOfSymbol(badge.icon) || `Badge ${idx + 1}`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Remove badge"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 ml-0.5 mb-1 block">Symbol</label>
                  <ThemedSelect
                    value={badge.icon || "return"}
                    onChange={(e) => handleUpdate(idx, e.target.value)}
                    data-testid={`badge-symbol-${idx}`}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    {TRUST_BADGE_ICON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </ThemedSelect>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Button */}
      {badges.length < maxBadges && (
        <button
          type="button"
          onClick={handleAdd}
          className="w-full py-2 px-3 rounded-xl border border-dashed border-slate-300 hover:border-primary/60 bg-white hover:bg-slate-50 text-slate-700 hover:text-primary text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
        >
          <Plus size={14} />
          <span>Add a badge ({badges.length}/{maxBadges})</span>
        </button>
      )}

      {/* Live Preview of the Cards as they appear on Product Details */}
      {badges.length > 0 && (
        <div className="pt-2 border-t border-slate-200/60">
          <p className="text-[11px] font-bold text-slate-500 mb-2">
            How customers will see it:
          </p>
          <div
            className={cn(
              "grid gap-2 p-2.5 rounded-xl bg-slate-100/70 border border-slate-200/80",
              badges.length === 1 ? "grid-cols-1 max-w-[200px] mx-auto" : badges.length === 2 ? "grid-cols-2" : "grid-cols-3"
            )}
          >
            {badges.map((b, idx) => {
              const IconComp = getBadgeIconComponent(b.icon);
              return (
                <div
                  key={idx}
                  className="flex flex-col items-center justify-center p-2.5 text-center bg-white rounded-xl border border-slate-200/80 shadow-2xs"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-800 mb-1.5">
                    <IconComp size={15} strokeWidth={2.3} />
                  </div>
                  <div className="flex items-center justify-center gap-0.5 text-[10.5px] font-bold text-slate-900 leading-tight">
                    <span className="truncate">{headingOfSymbol(b.icon)}</span>
                    {b.icon === "return" && (
                      <ChevronRight size={10} className="text-slate-400 shrink-0" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default TrustBadgesManager;

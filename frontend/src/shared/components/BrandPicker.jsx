import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Brand choice of the product form. The seller taps a brand (logo + name) that the admin made for this header
 * category. A mobile MUST use one of them. Other products may use "Other brand" and type a name (optional).
 *
 *   brands    : [{ _id, name, logo, storeName }]  (only the brands of the chosen header)
 *   brandId   : the chosen brand's id ("" = none)
 *   brandText : the typed brand (only when no listed brand is used)
 *   onChange  : ({ brandId, brand }) => void   (brand = the name)
 */
export default function BrandPicker({ brands = [], brandId = "", brandText = "", onChange, mustPickFromList = false, loading = false }) {
  const [query, setQuery] = useState("");
  const [otherOpen, setOtherOpen] = useState(false);
  const showSearch = brands.length > 12;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? brands.filter((b) => b.name.toLowerCase().includes(q)) : brands;
  }, [brands, query]);
  const otherSelected = !brandId && (otherOpen || Boolean(brandText));

  if (loading) return <p className="text-sm text-slate-500">Loading brands…</p>;

  if (brands.length === 0) {
    if (mustPickFromList) {
      return (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm font-semibold text-amber-800" data-testid="brand-none-for-mobile">
          No brand is added for this category yet. Please ask the admin to add your brand in “Brands”, then come back.
        </p>
      );
    }
    return (
      <input
        value={brandText}
        onChange={(e) => onChange({ brandId: "", brand: e.target.value })}
        placeholder="Brand name (optional), e.g. Amul"
        maxLength={100}
        data-testid="brand-text"
        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/10"
      />
    );
  }

  return (
    <div className="space-y-3" data-testid="brand-picker">
      {showSearch && (
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search brand"
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold outline-none"
        />
      )}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
        {shown.map((b) => {
          const on = String(brandId) === String(b._id);
          return (
            <button
              key={b._id}
              type="button"
              aria-pressed={on}
              data-testid={`brand-tile-${b.name}`}
              onClick={() => {
                setOtherOpen(false);
                onChange({ brandId: b._id, brand: b.name });
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 bg-white p-2.5 min-h-[88px] text-center cursor-pointer transition-colors",
                on ? "border-primary bg-primary/5" : "border-slate-200 hover:border-slate-300",
              )}
            >
              {b.logo ? (
                <img src={b.logo} alt="" className="h-9 w-full object-contain" loading="lazy" />
              ) : (
                <span className="h-9 w-9 rounded-full bg-slate-100 flex items-center justify-center text-sm font-black text-slate-500">{b.name.slice(0, 1)}</span>
              )}
              <span className="text-[12px] font-extrabold text-slate-800 leading-tight break-words">{b.name}</span>
            </button>
          );
        })}
        {!mustPickFromList && (
          <button
            type="button"
            aria-pressed={otherSelected}
            data-testid="brand-tile-other"
            onClick={() => {
              setOtherOpen(true);
              onChange({ brandId: "", brand: brandText });
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed bg-white p-2.5 min-h-[88px] text-center cursor-pointer",
              otherSelected ? "border-primary bg-primary/5" : "border-slate-300",
            )}
          >
            <span className="text-xl leading-none">＋</span>
            <span className="text-[12px] font-extrabold text-slate-700 leading-tight">Other brand</span>
          </button>
        )}
      </div>
      {shown.length === 0 && <p className="text-sm text-slate-500">No brand found. Try another name.</p>}
      {otherSelected && !mustPickFromList && (
        <input
          value={brandText}
          onChange={(e) => onChange({ brandId: "", brand: e.target.value })}
          placeholder="Type the brand name (optional)"
          maxLength={100}
          data-testid="brand-text"
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/10"
        />
      )}
    </div>
  );
}

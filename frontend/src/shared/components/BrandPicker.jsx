import React, { useState } from "react";
import ThemedSelect from "./ThemedSelect";

const OTHER = "__other__";
const fieldCls =
  "w-full rounded-xl border-none bg-slate-100 px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-primary/10";

/**
 * Brand choice of the product form: a dropdown of the brands the admin made for this header category
 * (so a long brand list does not fill the screen). A mobile MUST use one of them. Other products may choose
 * "Other brand" and type a name (optional).
 *
 *   brands    : [{ _id, name, logo, storeName }]  (only the brands of the chosen header)
 *   brandId   : the chosen brand's id ("" = none)
 *   brandText : the typed brand (only when no listed brand is used)
 *   onChange  : ({ brandId, brand }) => void   (brand = the name)
 */
export default function BrandPicker({ brands = [], brandId = "", brandText = "", onChange, mustPickFromList = false, loading = false }) {
  const [otherOpen, setOtherOpen] = useState(false);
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
        className={fieldCls}
      />
    );
  }

  const chosen = brands.find((b) => String(b._id) === String(brandId));
  const value = chosen ? String(chosen._id) : otherSelected ? OTHER : "";

  const choose = (next) => {
    if (next === OTHER) {
      setOtherOpen(true);
      onChange({ brandId: "", brand: brandText });
      return;
    }
    setOtherOpen(false);
    const hit = brands.find((b) => String(b._id) === next);
    onChange(hit ? { brandId: hit._id, brand: hit.name } : { brandId: "", brand: "" });
  };

  return (
    <div className="space-y-3" data-testid="brand-picker">
      <div className="flex items-center gap-3">
        {chosen?.logo && (
          <span className="h-11 w-14 shrink-0 rounded-xl border border-slate-200 bg-white p-1 flex items-center justify-center" data-testid="brand-logo-preview">
            <img src={chosen.logo} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        )}
        <ThemedSelect value={value} onChange={(e) => choose(e.target.value)} data-testid="brand-select" className={fieldCls}>
          <option value="">{mustPickFromList ? "Select the brand" : "Select brand (optional)"}</option>
          {brands.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name}
            </option>
          ))}
          {!mustPickFromList && <option value={OTHER}>Other brand (type the name)</option>}
        </ThemedSelect>
      </div>
      {otherSelected && !mustPickFromList && (
        <input
          value={brandText}
          onChange={(e) => onChange({ brandId: "", brand: e.target.value })}
          placeholder="Type the brand name (optional)"
          maxLength={100}
          data-testid="brand-text"
          className={fieldCls}
        />
      )}
    </div>
  );
}

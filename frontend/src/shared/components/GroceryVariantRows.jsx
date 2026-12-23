import React, { useEffect, useState } from "react";
import ThemedSelect from "./ThemedSelect";
import { Plus, Trash2 } from "lucide-react";
import { PACK_UNITS, packSizeLabel, parsePackSize } from "@/shared/utils/productTemplates";

const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");

const inputCls =
  "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10";
const labelCls = "mb-1 block text-[11px] font-bold leading-tight text-slate-600";

const AXIS = "Quantity";
let rowCounter = 0;
const newRow = () => ({
  id: `g${Date.now().toString(36)}${(rowCounter += 1)}`,
  name: "",
  options: { [AXIS]: "" },
  price: "",
  salePrice: "",
  stock: "",
  sku: "",
  images: [],
});
const keyOfRow = (v, i) => v.id || v.sku || `i${i}`;

/**
 * Grocery pack sizes as plain cards - one card = one pack size (250 g, 500 g, 1 kg ...):
 *   size (number + unit), actual price (MRP), selling price, stock.
 * The only option is "Quantity"; its list of values is worked out from the cards. The customer sees the pack size
 * as "Selected Quantity: 1 kg" and as "(1 kg)" after the product name. The photos are the product's own photos.
 *
 * Controlled like VariantMatrixEditor: variants in, onChange({ variantOptions, variants }) out.
 */
export default function GroceryVariantRows({ variants, onChange, priceLabel = "Actual price (MRP)", saleLabel = "Selling price" }) {
  const [edit, setEdit] = useState({}); // row key -> { amount, unit } while typing ("1." is not a size yet)

  const partsOf = (v, i) => {
    const k = keyOfRow(v, i);
    if (edit[k]) return edit[k];
    const parsed = parsePackSize(v.options?.[AXIS]);
    return parsed || { amount: "", unit: "g" };
  };

  // from the cards to the option list
  const commit = (rows) => {
    const values = [];
    const seen = new Set();
    for (const r of rows) {
      const val = clean(r.options?.[AXIS]);
      if (val && !seen.has(val.toLowerCase())) { seen.add(val.toLowerCase()); values.push(val); }
    }
    onChange({ variantOptions: [{ name: AXIS, values, hasImages: false }], variants: rows });
  };

  const patchRow = (i, patch) => commit(variants.map((v, idx) => (idx === i ? { ...v, ...patch } : v)));

  const setParts = (i, next) => {
    const v = variants[i];
    setEdit((e) => ({ ...e, [keyOfRow(v, i)]: next }));
    const label = packSizeLabel(next.amount, next.unit);
    patchRow(i, { name: label, options: { ...(v.options || {}), [AXIS]: label } });
  };

  const addRow = () => commit([...variants, newRow()]);
  const removeRow = (i) => commit(variants.filter((_, idx) => idx !== i));

  // a new product starts with one empty card
  useEffect(() => {
    if (!variants.length) commit([newRow()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variants.length]);

  return (
    <div className="space-y-4" data-testid="grocery-variants">
      <div>
        <h4 className="text-sm font-black text-slate-900">Pack sizes</h4>
        <p className="text-xs text-slate-500 mt-0.5">
          Fill one card for each pack you sell (for example 500 g and 1 kg). Every pack has its own price and stock. For another size, press Add another pack size.
        </p>
      </div>

      {variants.map((v, i) => {
        const parts = partsOf(v, i);
        const mrp = Number(v.price);
        const sell = Number(v.salePrice);
        const off = mrp > 0 && sell > 0 && sell < mrp ? Math.round(((mrp - sell) / mrp) * 100) : 0;
        const title = packSizeLabel(parts.amount, parts.unit) || `Pack ${i + 1}`;
        return (
          <div key={keyOfRow(v, i)} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3" data-testid={`pack-card-${i}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black text-slate-900" data-testid={`pack-title-${i}`}>{title}</span>
              {variants.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRow(i)}
                  title="Remove this pack size"
                  aria-label="Remove this pack size"
                  data-testid={`pack-remove-${i}`}
                  className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className={labelCls}>Pack size <span className="text-rose-500">*</span></label>
                <div className="grid grid-cols-[1fr_6.5rem] gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={parts.amount}
                    onChange={(e) => setParts(i, { ...parts, amount: e.target.value })}
                    placeholder="500"
                    data-testid={`pack-amount-${i}`}
                    className={inputCls}
                  />
                  <ThemedSelect value={parts.unit} onChange={(e) => setParts(i, { ...parts, unit: e.target.value })} data-testid={`pack-unit-${i}`} className={inputCls}>
                    {PACK_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </ThemedSelect>
                </div>
              </div>
              <div>
                <label className={labelCls}>{priceLabel} <span className="text-rose-500">*</span></label>
                <input type="number" inputMode="decimal" min="0" value={v.price ?? ""} onChange={(e) => patchRow(i, { price: e.target.value })} placeholder="81" data-testid={`pack-mrp-${i}`} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>{saleLabel} <span className="text-rose-500">*</span></label>
                <input type="number" inputMode="decimal" min="0" value={v.salePrice ?? ""} onChange={(e) => patchRow(i, { salePrice: e.target.value })} placeholder="79" data-testid={`pack-selling-${i}`} className={inputCls} />
                {off > 0 && <p className="mt-1 text-[11px] font-bold text-emerald-600">{off}% off</p>}
              </div>
              <div>
                <label className={labelCls}>Stock <span className="text-rose-500">*</span></label>
                <input type="number" inputMode="numeric" min="0" step="1" value={v.stock ?? ""} onChange={(e) => patchRow(i, { stock: e.target.value })} placeholder="20" data-testid={`pack-stock-${i}`} className={inputCls} />
              </div>
            </div>
          </div>
        );
      })}

      <button
        type="button"
        onClick={addRow}
        data-testid="pack-add"
        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-primary/50 bg-primary/5 px-4 py-2.5 text-xs font-extrabold text-primary hover:bg-primary/10"
      >
        <Plus size={14} /> Add another pack size
      </button>
    </div>
  );
}

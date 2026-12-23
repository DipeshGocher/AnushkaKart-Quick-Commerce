import React, { useEffect, useRef, useState } from "react";
import ThemedSelect from "./ThemedSelect";
import { Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_PACK_PHOTOS, PACK_UNITS, newPackPhotoId, packPhotosOf, packSizeLabel, parsePackSize } from "@/shared/utils/productTemplates";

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
  photos: [],
});
const keyOfRow = (v, i) => v.id || v.sku || `i${i}`;

/**
 * Grocery pack sizes as plain cards - one card = one pack size (250 g, 500 g, 1 kg ...):
 *   size (number + unit), actual price (MRP), selling price, stock.
 * The only option is "Quantity"; its list of values is worked out from the cards. The customer sees the pack size
 * as "Selected Quantity: 1 kg" and as "(1 kg)" after the product name. Every pack has its own photos (select many at
 * once); tick ✓ one photo of all packs for the front (home screen / product list). The product page slides to the photos
 * of the chosen pack.
 *
 * Controlled like VariantMatrixEditor: variants in, onChange({ variantOptions, variants }) out.
 * Photos live in variant.photos = [{ id, file?, url?, preview }]; the front photo id is frontId / onFrontChange(id).
 */
export default function GroceryVariantRows({ variants, onChange, frontId = null, onFrontChange, priceLabel = "Actual price (MRP)", saleLabel = "Selling price" }) {
  const [edit, setEdit] = useState({}); // row key -> { amount, unit } while typing ("1." is not a size yet)
  const inputs = useRef({}); // row index -> hidden file input
  const allPhotos = variants.flatMap((v) => packPhotosOf(v));
  const shownFront = allPhotos.some((p) => p.id === frontId) ? frontId : allPhotos[0]?.id || null;

  const addPhotos = (i, fileList) => {
    const v = variants[i];
    const have = packPhotosOf(v);
    const room = MAX_PACK_PHOTOS - have.length;
    const picked = Array.from(fileList || []).filter((f) => /^image\//.test(f.type || "")).slice(0, Math.max(0, room));
    if (!picked.length) return;
    const fresh = picked.map((file) => ({ id: newPackPhotoId(), file, preview: URL.createObjectURL(file) }));
    patchRow(i, { photos: [...have, ...fresh] });
    if (!allPhotos.length && onFrontChange) onFrontChange(fresh[0].id);
  };
  const removePhoto = (i, id) => {
    const have = packPhotosOf(variants[i]);
    const gone = have.find((p) => p.id === id);
    if (gone?.preview?.startsWith("blob:")) URL.revokeObjectURL(gone.preview);
    patchRow(i, { photos: have.filter((p) => p.id !== id) });
    if (id === frontId && onFrontChange) onFrontChange(null);
  };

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
  const removeRow = (i) => {
    if (packPhotosOf(variants[i]).some((p) => p.id === frontId) && onFrontChange) onFrontChange(null);
    commit(variants.filter((_, idx) => idx !== i));
  };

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

            <div className="border-t border-dashed border-slate-200 pt-3 space-y-2" data-testid={`pack-photos-${i}`}>
              <div>
                <p className="text-xs font-black text-slate-900">Photos of this pack</p>
                <p className="text-[11px] text-slate-500">Select many photos at once (up to {MAX_PACK_PHOTOS}). Tick ✓ the photo to show on the front (home screen and product list). Customers see these photos when they choose this pack.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                {packPhotosOf(v).map((p, n) => {
                  const isFront = p.id === shownFront;
                  return (
                    <div key={p.id} data-testid={`pack-${i}-photo-${n}`} className={cn("relative h-24 w-24 overflow-hidden rounded-xl border bg-white", isFront ? "border-2 border-emerald-500" : "border-slate-200")}>
                      <img src={p.preview} alt={`${title} photo ${n + 1}`} className="h-full w-full object-contain p-1" />
                      <button type="button" onClick={() => removePhoto(i, p.id)} data-testid={`pack-${i}-photo-remove-${n}`} aria-label="Remove photo" className="absolute right-1 top-1 h-5 w-5 rounded-full bg-rose-500 text-white flex items-center justify-center">
                        <X size={12} />
                      </button>
                      {isFront ? (
                        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-emerald-600 py-0.5 text-center text-[9px] font-black uppercase text-white" data-testid={`pack-${i}-photo-front-${n}`}>✓ Front</span>
                      ) : (
                        <button type="button" onClick={() => onFrontChange && onFrontChange(p.id)} data-testid={`pack-${i}-photo-pick-${n}`} aria-label="Show this photo on the front" title="Show this photo on the front" className="absolute bottom-1 left-1 h-5 w-5 rounded-full border-2 border-slate-300 bg-white/90" />
                      )}
                    </div>
                  );
                })}
                {packPhotosOf(v).length < MAX_PACK_PHOTOS && (
                  <button type="button" onClick={() => inputs.current[i]?.click()} data-testid={`pack-${i}-photos-add`} aria-label="Add photos" className="h-24 w-24 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-primary/50 hover:text-primary flex flex-col items-center justify-center gap-1">
                    <Plus size={22} />
                    <span className="text-[10px] font-bold">Add photos</span>
                  </button>
                )}
                <input
                  ref={(el) => { inputs.current[i] = el; }}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  data-testid={`pack-${i}-photos-input`}
                  onChange={(e) => { addPhotos(i, e.target.files); e.target.value = ""; }}
                />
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

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import ThemedSelect from "./ThemedSelect";
import { OPTION_PRESETS, resolveFrontPhoto, swatchOf, variantLabel } from "@/shared/utils/variantMatrix";

const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const keyOf = (v) => clean(v).toLowerCase();

const inputCls =
  "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10";
const labelCls = "mb-1 block text-[11px] font-bold leading-tight text-slate-600";

const MAX_PHOTOS = 5;
const NICE_LABEL = { ram: "RAM", storage: "Storage (ROM)", color: "Color" };

let rowCounter = 0;
const newRow = (axes) => ({
  id: `m${Date.now().toString(36)}${(rowCounter += 1)}`,
  name: "",
  options: Object.fromEntries((axes || []).map((a) => [a.name, ""])),
  price: "",
  salePrice: "",
  stock: "",
  sku: "",
  images: [],
});

/**
 * Mobile variants as plain cards - one card = one variant:
 *   RAM, Storage, Color (dropdowns), actual price, selling price, stock.
 * "Add another variant" gives a fresh card. The option lists (RAM / Storage / Color values) and the
 * colour photo groups are worked out by the code from the cards - the seller never sees them.
 *
 * Controlled like VariantMatrixEditor: axes + variants in, onChange({ variantOptions, variants }) out.
 */
// The tick under a photo: "show THIS photo on the front (home screen / product list)". One for the whole product.
function FrontTick({ selected, onPick, testid }) {
  if (selected) {
    return (
      <span
        data-testid={testid}
        data-front="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-emerald-600 py-0.5 text-center text-[9px] font-black uppercase leading-none tracking-wide text-white"
      >
        ✓ Front
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onPick}
      data-testid={testid}
      data-front="false"
      className="absolute bottom-0.5 left-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-slate-300 bg-white/90 text-[11px] leading-none text-transparent hover:border-emerald-500 hover:text-emerald-500"
      aria-label="Show this photo on the front"
      title="Show this photo on the front"
    >
      ✓
    </button>
  );
}

export default function MobileVariantRows({ axes, variants, onChange, groupFiles = {}, setGroupFiles, mainImage = "", mainPhoto = null, onFrontChange, priceLabel = "Actual price (MRP)", saleLabel = "Selling price", suggestions = null }) {
  const [other, setOther] = useState({}); // "<rowId>|<axis>" -> true while the "type your own" box is open
  const [otherText, setOtherText] = useState({});

  // from the cards to the option lists + the photos of each colour
  const commit = (rows) => {
    const nextAxes = axes.map((a) => {
      const values = [];
      const seen = new Set();
      for (const r of rows) {
        const val = clean(r.options?.[a.name]);
        if (val && !seen.has(keyOf(val))) { seen.add(keyOf(val)); values.push(val); }
      }
      return { ...a, values };
    });
    // every card of one colour shows the same saved photos
    const photoAxis = nextAxes.find((a) => a.hasImages);
    let list = rows;
    if (photoAxis) {
      const byColour = new Map();
      for (const r of rows) {
        const k = keyOf(r.options?.[photoAxis.name]);
        if (!k) continue;
        const saved = (r.images || []).filter((u) => typeof u === "string");
        if (saved.length && !byColour.has(k)) byColour.set(k, saved);
      }
      list = rows.map((r) => {
        const k = keyOf(r.options?.[photoAxis.name]);
        return k ? { ...r, images: [...(byColour.get(k) || [])] } : { ...r, images: [] };
      });
    }
    onChange({
      variantOptions: nextAxes,
      variants: list.map((r) => ({ ...r, name: variantLabel(r.options, nextAxes) })),
    });
  };

  // always start with one card to fill
  useEffect(() => {
    if (axes.length && variants.length === 0) commit([newRow(axes)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variants.length, axes.length]);

  const patch = (i, changes) => commit(variants.map((r, idx) => (idx === i ? { ...r, ...changes } : r)));

  const setOption = (i, axis, raw) => {
    let value = clean(raw);
    // a value that already exists keeps its first spelling (so "8gb" and "8 GB" do not become two values)
    const known = variants.map((r) => clean(r.options?.[axis.name])).find((x) => x && keyOf(x) === keyOf(value));
    if (known) value = known;
    const row = variants[i];
    const colourChanged = axis.hasImages && keyOf(row.options?.[axis.name]) !== keyOf(value);
    patch(i, {
      options: { ...(row.options || {}), [axis.name]: value },
      // the old colour's photos do not belong to the new colour
      ...(colourChanged ? { images: [] } : {}),
    });
  };

  const closeOther = (i, axis) => setOther((o) => ({ ...o, [`${variants[i]?.id}|${axis.name}`]: false }));
  const commitOther = (i, axis) => {
    const k = `${variants[i]?.id}|${axis.name}`;
    const typed = otherText[k];
    setOtherText((t) => ({ ...t, [k]: "" }));
    closeOther(i, axis);
    if (clean(typed)) setOption(i, axis, typed);
  };

  const addVariant = () => commit([...variants, newRow(axes)]);
  const removeVariant = (i) => {
    const rest = variants.filter((_, idx) => idx !== i);
    commit(rest.length ? rest : [newRow(axes)]);
  };

  // ---- photos: one set per colour, shown inside every card of that colour
  const photoAxis = axes.find((a) => a.hasImages);
  const savedPhotos = (v) => (v.images || []).filter((u) => typeof u === "string");
  const freshPhotos = (colour) => groupFiles[colour] || [];
  const addPhotos = (colour, saved, fileList) => {
    const room = MAX_PHOTOS - saved.length - freshPhotos(colour).length;
    const all = Array.from(fileList || []);
    const picked = all.slice(0, Math.max(0, room));
    if (picked.length && picked.length < all.length) toast.info(`Only ${picked.length} of ${all.length} photos added. One color can have ${MAX_PHOTOS} photos.`);
    if (!picked.length) return toast.error(`Maximum ${MAX_PHOTOS} photos for one ${(photoAxis?.name || "color").toLowerCase()}.`);
    setGroupFiles?.({ ...groupFiles, [colour]: [...freshPhotos(colour), ...picked] });
  };
  // which photo is the front photo right now (what the seller ticked, or what the server will pick)
  const front = resolveFrontPhoto({ axes, variants, groupFiles, mainImage, mainPhoto });
  const canPickFront = typeof onFrontChange === "function";
  const pickSaved = (url) => onFrontChange?.({ mainImage: url, mainPhoto: null });
  const pickFresh = (colour, n) => onFrontChange?.({ mainImage: null, mainPhoto: { colour, n } });

  const removeNewPhoto = (colour, n) => {
    setGroupFiles?.({ ...groupFiles, [colour]: freshPhotos(colour).filter((_, i) => i !== n) });
    // keep the tick on the same photo when the ones before it move up
    if (mainPhoto && keyOf(mainPhoto.colour) === keyOf(colour)) {
      if (mainPhoto.n === n) onFrontChange?.({ mainPhoto: null });
      else if (n < mainPhoto.n) onFrontChange?.({ mainPhoto: { ...mainPhoto, n: mainPhoto.n - 1 } });
    }
  };
  const removeSavedPhoto = (colour, url) => {
    commit(
      variants.map((r) => (keyOf(r.options?.[photoAxis.name]) === keyOf(colour) ? { ...r, images: (r.images || []).filter((u) => u !== url) } : r)),
    );
    if (url === mainImage) onFrontChange?.({ mainImage: null });   // the server then picks the first photo again
  };

  // two cards with the same RAM + Storage + Color
  const comboOf = (r) => axes.map((a) => keyOf(r.options?.[a.name])).join("|");
  const sameAs = (i) => {
    const mine = comboOf(variants[i]);
    if (axes.some((a) => !clean(variants[i].options?.[a.name]))) return -1;
    return variants.findIndex((r, idx) => idx < i && comboOf(r) === mine);
  };

  return (
    <div className="space-y-4" data-testid="mobile-variants">
      <div className="space-y-3">
        {variants.map((v, i) => {
          const dup = sameAs(i);
          return (
            <div key={v.id || i} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5" data-testid={`mv-row-${i}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-black text-slate-900">Variant {i + 1}</p>
                {variants.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeVariant(i)}
                    data-testid={`mv-remove-${i}`}
                    className="rounded-xl px-3 py-1 text-xl font-bold leading-none text-rose-500 hover:bg-rose-50"
                    aria-label={`Remove variant ${i + 1}`}
                    title="Remove this variant"
                  >
                    ×
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {axes.map((a, axisIdx) => {
                  const key = keyOf(a.name);
                  const current = clean(v.options?.[a.name]);
                  // a form built by the admin brings its own values; the mobile uses the ready lists
                  const singles = suggestions ? suggestions[a.name] || [] : OPTION_PRESETS[key]?.singles || [];
                  const custom = current && !singles.some((s) => keyOf(s) === keyOf(current)) ? [current] : [];
                  const otherKey = `${v.id}|${a.name}`;
                  return (
                    <div key={a.name} className={`min-w-0 ${axisIdx === axes.length - 1 && axes.length % 2 === 1 ? "col-span-2 sm:col-span-1" : ""}`}>
                      <label className={labelCls}>{NICE_LABEL[key] || a.name}</label>
                      <ThemedSelect
                        value={current}
                        onChange={(e) => {
                          if (e.target.value === "__other__") setOther((o) => ({ ...o, [otherKey]: true }));
                          else setOption(i, a, e.target.value);
                        }}
                        data-testid={`mv-${key}-${i}`}
                        className={inputCls + " cursor-pointer"}
                      >
                        <option value="">Select</option>
                        {[...singles, ...custom].map((s) => (
                          <option key={s} value={s} data-swatch={key === "color" ? swatchOf(s) || "" : ""}>{s}</option>
                        ))}
                        <option value="__other__">Other (type your own)</option>
                      </ThemedSelect>
                    </div>
                  );
                })}
              </div>

              {axes.map((a) => {
                const otherKey = `${v.id}|${a.name}`;
                if (!other[otherKey]) return null;
                return (
                  <input
                    key={otherKey}
                    autoFocus
                    value={otherText[otherKey] || ""}
                    onChange={(e) => setOtherText((t) => ({ ...t, [otherKey]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commitOther(i, a); } }}
                    onBlur={() => commitOther(i, a)}
                    placeholder={`Type your ${NICE_LABEL[keyOf(a.name)] || a.name} and press Enter`}
                    data-testid={`mv-other-${keyOf(a.name)}-${i}`}
                    className={inputCls}
                  />
                );
              })}

              <div className="grid grid-cols-3 items-end gap-2">
                {[["price", priceLabel, "price"], ["salePrice", saleLabel, "sale"], ["stock", "Stock", "stock"]].map(([k, label, tid]) => (
                  <div key={k} className="min-w-0">
                    <label className={labelCls}>{label}</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={v[k] ?? ""}
                      onChange={(e) => patch(i, { [k]: e.target.value })}
                      data-testid={`mv-${tid}-${i}`}
                      className={inputCls}
                    />
                  </div>
                ))}
              </div>

              {photoAxis && clean(v.options?.[photoAxis.name]) && (() => {
                const colour = clean(v.options[photoAxis.name]);
                const saved = savedPhotos(v);
                const fresh = freshPhotos(colour);
                return (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-2.5" data-testid={`mv-photos-${i}`}>
                    <p className="text-[11px] font-bold text-slate-600">
                      Photos of {colour} <span className="font-medium text-slate-400">(all {colour} variants use these, up to {MAX_PHOTOS}). You can select many photos at once.</span>
                    </p>
                    {canPickFront && <p className="text-[11px] font-bold text-emerald-700" data-testid="mv-front-hint">Tick ✓ the photo to show on the front (home screen and product list).</p>}
                    <div className="flex flex-wrap gap-2">
                      {saved.map((u) => (
                        <div key={u} className={`relative h-16 w-16 overflow-hidden rounded-xl border bg-white ${front?.kind === "saved" && front.url === u ? "border-emerald-500 ring-2 ring-emerald-500" : "border-slate-200"}`}>
                          <img src={u} alt="" className="h-full w-full object-cover" />
                          <button type="button" onClick={() => removeSavedPhoto(colour, u)} className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-xs text-white" aria-label="Remove photo">×</button>
                          {canPickFront && <FrontTick selected={front?.kind === "saved" && front.url === u} onPick={() => pickSaved(u)} testid={`mv-front-saved-${colour}-${saved.indexOf(u)}`} />}
                        </div>
                      ))}
                      {fresh.map((f, n) => (
                        <div key={n} className={`relative h-16 w-16 overflow-hidden rounded-xl border bg-white ${front?.kind === "fresh" && keyOf(front.colour) === keyOf(colour) && front.n === n ? "border-emerald-500 ring-2 ring-emerald-500" : "border-slate-200"}`}>
                          <img src={URL.createObjectURL(f)} alt="" className="h-full w-full object-cover" />
                          <button type="button" onClick={() => removeNewPhoto(colour, n)} className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-xs text-white" aria-label="Remove photo">×</button>
                          {canPickFront && <FrontTick selected={front?.kind === "fresh" && keyOf(front.colour) === keyOf(colour) && front.n === n} onPick={() => pickFresh(colour, n)} testid={`mv-front-new-${colour}-${n}`} />}
                        </div>
                      ))}
                      {saved.length + fresh.length < MAX_PHOTOS && (
                        <label className="relative flex h-16 w-16 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-xl text-slate-400 hover:border-primary/50">
                          +
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            data-testid={`vm-photo-input-${colour}-${i}`}
                            className="absolute inset-0 cursor-pointer opacity-0"
                            onChange={(e) => { addPhotos(colour, saved, e.target.files); e.target.value = ""; }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })()}

              {dup >= 0 && (
                <p className="text-[11px] font-bold text-rose-600" data-testid={`mv-dup-${i}`}>
                  Same {axes.map((a) => a.name).join(", ").replace(/, ([^,]*)$/, " and $1")} as Variant {dup + 1}. Please change one of them.
                </p>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={addVariant}
        data-testid="mv-add"
        className="w-full rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-sm font-bold text-primary hover:bg-primary/10"
      >
        + Add another variant
      </button>
    </div>
  );
}

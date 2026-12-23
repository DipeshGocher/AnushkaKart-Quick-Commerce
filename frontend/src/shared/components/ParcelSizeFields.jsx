import React, { useState } from "react";
import { HiOutlineScale } from "react-icons/hi2";
import ThemedSelect from "./ThemedSelect";
import {
  GROCERY_PACKING_PRESETS,
  PACKING_PRESETS,
  cmToInch,
  composeWeight,
  fmtKg,
  inchToCm,
  matchPreset,
  parcelAdvice,
  parcelSummary,
  parseWeightInput,
} from "@/shared/utils/parcel";

const inputCls =
  "w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20";
const labelCls = "text-[10px] font-bold text-slate-600 uppercase tracking-wider";

const presetCls =
  "w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold outline-none cursor-pointer focus:ring-2 focus:ring-primary/20 transition-all";
const unitCls =
  "w-[4.75rem] shrink-0 px-2.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20";

const SIDES = [
  ["length", "Length"],
  ["breadth", "Width"],
  ["height", "Height"],
];

/** A simple box with its three sides named, so nobody has to guess which side is which. */
function BoxDiagram() {
  return (
    <svg viewBox="-24 0 224 130" className="h-28 w-48 shrink-0" role="img" aria-label="Box with length, width and height" data-testid="parcel-diagram">
      {/* front, top, right side */}
      <polygon points="30,50 120,50 120,110 30,110" fill="#f8fafc" stroke="#475569" strokeWidth="2" />
      <polygon points="30,50 60,25 150,25 120,50" fill="#e2e8f0" stroke="#475569" strokeWidth="2" />
      <polygon points="120,50 150,25 150,85 120,110" fill="#cbd5e1" stroke="#475569" strokeWidth="2" />
      {/* labels */}
      <text x="75" y="126" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f766e">Length</text>
      <text x="172" y="62" textAnchor="middle" fontSize="11" fontWeight="700" fill="#b45309">Width</text>
      <text x="14" y="84" textAnchor="middle" fontSize="11" fontWeight="700" fill="#4338ca">Height</text>
    </svg>
  );
}

/**
 * Parcel weight (number + g/kg) and box size. All four are required: the courier charges by the bigger of the
 * real weight and the box volume (L x W x H / 5000).
 *   - ready packing sizes fill the three sides in one tap
 *   - the sides can be typed in cm or inch; formData ALWAYS keeps cm (the courier only knows cm)
 *   - a live note says how many kg the courier will count
 * formData.weight stays one text value ("500 g"), so saving works as before.
 */
export default function ParcelSizeFields({ formData, setFormData, grocery = false }) {
  const presets = grocery ? GROCERY_PACKING_PRESETS : PACKING_PRESETS;
  const initial = parseWeightInput(formData.weight);
  const [unit, setUnit] = useState(initial.unit);
  const { value } = parseWeightInput(formData.weight);
  // a half typed number like "1." must not be thrown away
  const [typed, setTyped] = useState(value);
  const shown = parseWeightInput(formData.weight).value === "" && typed === "" ? "" : typed || value;

  const [sideUnit, setSideUnit] = useState("cm"); // how the three sides are typed; saved cm either way
  const [inchText, setInchText] = useState({}); // what was typed in inch (so "3." is not cut while typing)

  const setWeight = (v, u) => {
    setTyped(v);
    setFormData((prev) => ({ ...prev, weight: composeWeight(v, u) }));
  };
  const setCm = (key, v) => setFormData((prev) => ({ ...prev, [key]: v === "" ? "" : Math.max(0, Number(v)) }));
  const setInch = (key, v) => {
    setInchText((prev) => ({ ...prev, [key]: v }));
    setCm(key, v === "" ? "" : inchToCm(v));
  };
  const pickPreset = (p) => {
    setInchText({});
    setFormData((prev) => ({ ...prev, length: p.length, breadth: p.breadth, height: p.height }));
  };

  /** What the box shows in inch mode: the typed text while it still means the saved cm, else the saved cm in inch. */
  const inchShown = (key) => {
    const cm = formData[key];
    if (cm === "" || cm == null) return "";
    const text = inchText[key];
    if (text !== undefined && inchToCm(text) === Number(cm)) return text;
    return String(cmToInch(cm));
  };

  const chosen = matchPreset(formData, presets);
  const filled = ["length", "breadth", "height"].some((k) => formData[k] !== "" && formData[k] != null);
  const summary = parcelSummary(formData);
  const advice = parcelAdvice(formData);
  const inInch = sideUnit === "inch";

  return (
    <div className="bg-slate-50/90 p-5 rounded-2xl border border-slate-200/90 space-y-4" data-testid="parcel-fields">
      <div>
        <h4 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
          <HiOutlineScale className="h-4 w-4 text-primary" />
          Parcel weight and size <span className="text-rose-500">*</span>
        </h4>
      </div>

      {/* 1. ready packing sizes (one dropdown; the size boxes below are filled by it) */}
      <div className="space-y-1.5" data-testid="parcel-presets">
        <p className={labelCls}>Pick your packing</p>
        <ThemedSelect
          value={chosen?.id || ""}
          onChange={(e) => {
            const p = presets.find((x) => x.id === e.target.value);
            if (p) pickPreset(p);
          }}
          data-testid="parcel-preset-select"
          className={presetCls}
        >
          <option value="">{filled ? "Your own size" : "Select your packing"}</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id} data-hint={p.example}>
              {p.label}
            </option>
          ))}
        </ThemedSelect>
      </div>

      {/* 2. the numbers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-[1.5fr_1fr_1fr_1fr] gap-4 items-end">
        <div className="space-y-1.5 flex flex-col">
          <label className={labelCls}>Weight with packing *</label>
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              step="any"
              value={shown}
              onChange={(e) => setWeight(e.target.value, unit)}
              data-testid="parcel-weight"
              className={inputCls + " min-w-0"}
              placeholder={unit === "kg" ? "e.g. 1.5" : "e.g. 500"}
            />
            <ThemedSelect
              value={unit}
              onChange={(e) => {
                setUnit(e.target.value);
                setWeight(typed || value, e.target.value);
              }}
              data-testid="parcel-unit"
              className={unitCls}
            >
              <option value="g">g</option>
              <option value="kg">kg</option>
            </ThemedSelect>
          </div>
        </div>

        {SIDES.map(([key, label]) => (
          <div key={key} className="space-y-1.5 flex flex-col">
            <label className={labelCls}>
              {label} - {inInch ? "inch" : "cm"} *
            </label>
            {inInch ? (
              <input
                type="number"
                min="0"
                step="any"
                value={inchShown(key)}
                onChange={(e) => setInch(key, e.target.value)}
                data-testid={`parcel-${key}-inch`}
                className={inputCls}
                placeholder="e.g. 8"
              />
            ) : (
              <input
                type="number"
                min="1"
                step="any"
                value={formData[key] ?? ""}
                onChange={(e) => setCm(key, e.target.value)}
                data-testid={`parcel-${key}`}
                className={inputCls}
                placeholder="e.g. 20"
              />
            )}
            {inInch && formData[key] !== "" && formData[key] != null && (
              <span className="text-[10px] font-semibold text-slate-500" data-testid={`parcel-${key}-saved-cm`}>
                = {formData[key]} cm
              </span>
            )}
          </div>
        ))}
      </div>

      {/* cm / inch */}
      <div className="flex items-center gap-2" data-testid="parcel-side-unit">
        <span className={labelCls}>Write size in</span>
        {["cm", "inch"].map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => setSideUnit(u)}
            data-testid={`parcel-side-unit-${u}`}
            aria-pressed={sideUnit === u}
            className={`rounded-lg border px-3 py-1 text-[11px] font-bold ${
              sideUnit === u ? "border-primary bg-primary text-white" : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            {u}
          </button>
        ))}
      </div>

      {/* 3. what the courier will count */}
      {summary ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-[11px] font-semibold text-emerald-900 space-y-0.5" data-testid="parcel-preview">
          <p className="text-xs" data-testid="parcel-billable">
            Courier will count: <b>{fmtKg(summary.billableKg)} kg</b>
            {summary.volumetricHeavier ? <span className="font-medium"> (the box is big, so the box weight is used)</span> : null}
          </p>
          <p className="font-medium text-emerald-700">
            Real weight {fmtKg(summary.actualKg)} kg · Box weight {fmtKg(summary.volumetricKg)} kg
          </p>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-[11px] font-medium text-slate-500" data-testid="parcel-preview-empty">
          Fill the weight and size. The courier weight will show here.
        </p>
      )}

      {advice.length > 0 && (
        <ul className="space-y-1.5" data-testid="parcel-advice">
          {advice.map((a, i) => (
            <li
              key={i}
              data-level={a.level}
              className={`rounded-lg px-3 py-2 text-[11px] font-semibold ${
                a.level === "warn" ? "border border-amber-300 bg-amber-50 text-amber-900" : "border border-sky-200 bg-sky-50 text-sky-900"
              }`}
            >
              {a.level === "warn" ? "⚠ " : "💡 "}
              {a.text}
            </li>
          ))}
        </ul>
      )}

      {/* 4. how to measure */}
      <details className="rounded-xl border border-slate-200 bg-white px-4 py-2.5" data-testid="parcel-howto">
        <summary className="cursor-pointer text-[11px] font-bold text-slate-700">How to measure?</summary>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <BoxDiagram />
          <ol className="list-decimal space-y-1 pl-5 text-[11px] font-medium text-slate-600">
            <li>Weigh the product inside the packing you will give to the courier.</li>
            <li>Measure the packing with a tape: the longest side is the length, the other flat side is the width, and how tall it stands is the height.</li>
            <li>If the size is less than the real one, the courier will charge extra from your payout.</li>
          </ol>
        </div>
      </details>
    </div>
  );
}

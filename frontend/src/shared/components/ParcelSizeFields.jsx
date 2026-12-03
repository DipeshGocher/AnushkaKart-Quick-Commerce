import React, { useState } from "react";
import { HiOutlineScale } from "react-icons/hi2";
import {
  PACKING_PRESETS,
  PARCEL_HINT,
  PARCEL_PENALTY_NOTE,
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

const SIDES = [
  ["length", "Length (लंबाई)"],
  ["breadth", "Width (चौड़ाई)"],
  ["height", "Height (ऊंचाई)"],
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
export default function ParcelSizeFields({ formData, setFormData }) {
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

  const chosen = matchPreset(formData);
  const summary = parcelSummary(formData);
  const advice = parcelAdvice(formData);
  const inInch = sideUnit === "inch";

  return (
    <div className="bg-slate-50/90 p-5 rounded-2xl border border-slate-200/90 space-y-4" data-testid="parcel-fields">
      <div>
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
          <HiOutlineScale className="h-4 w-4 text-primary" />
          Parcel Weight & Box Dimensions (पार्सल का वजन और साइज़) <span className="text-rose-500">*</span>
        </h4>
        <p className="text-[11px] text-slate-500 font-medium mt-0.5">💡 {PARCEL_HINT}</p>
        <p className="text-[11px] text-amber-700 font-semibold mt-0.5" data-testid="parcel-penalty-note">⚠ {PARCEL_PENALTY_NOTE}</p>
      </div>

      {/* 1. ready packing sizes */}
      <div className="space-y-1.5" data-testid="parcel-presets">
        <p className={labelCls}>Jaisa packing hai wo chuno (size apne aap bhar jayega)</p>
        <div className="flex flex-wrap gap-2">
          {PACKING_PRESETS.map((p) => {
            const on = chosen?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => pickPreset(p)}
                data-testid={`parcel-preset-${p.id}`}
                aria-pressed={on}
                title={`${p.example} — ${p.length} x ${p.breadth} x ${p.height} cm`}
                className={`rounded-xl border px-3 py-1.5 text-left text-[11px] font-bold transition ${
                  on ? "border-primary bg-primary/10 text-primary" : "border-slate-200 bg-white text-slate-700 hover:border-primary/60"
                }`}
              >
                {p.label}
                <span className="block text-[10px] font-medium text-slate-500">{p.example}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. the numbers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-end">
        <div className="space-y-1.5 flex flex-col">
          <label className={labelCls}>Weight with packing (वजन) *</label>
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              step="any"
              value={shown}
              onChange={(e) => setWeight(e.target.value, unit)}
              data-testid="parcel-weight"
              className={inputCls}
              placeholder={unit === "kg" ? "e.g. 1.5" : "e.g. 500"}
            />
            <select
              value={unit}
              onChange={(e) => {
                setUnit(e.target.value);
                setWeight(typed || value, e.target.value);
              }}
              data-testid="parcel-unit"
              className="rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold outline-none"
            >
              <option value="g">g</option>
              <option value="kg">kg</option>
            </select>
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
                = {formData[key]} cm (yahi save hoga)
              </span>
            )}
          </div>
        ))}
      </div>

      {/* cm / inch */}
      <div className="flex items-center gap-2" data-testid="parcel-side-unit">
        <span className={labelCls}>Size kis me likhna hai?</span>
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
          <p>
            Asli weight: <b>{fmtKg(summary.actualKg)} kg</b> · Box ke hisaab se weight: <b>{fmtKg(summary.volumetricKg)} kg</b>
            <span className="font-medium text-emerald-700"> (lambai x chaudai x oonchai ÷ 5000)</span>
          </p>
          <p className="text-xs" data-testid="parcel-billable">
            Courier ginega: <b>{fmtKg(summary.billableKg)} kg</b>
            {summary.volumetricHeavier ? <span className="font-medium"> (box bada hai, isliye box ka weight lagega)</span> : null}
          </p>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-[11px] font-medium text-slate-500" data-testid="parcel-preview-empty">
          Weight aur teeno size bharo, yahan dikhega ki courier kitna weight ginega.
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
        <summary className="cursor-pointer text-[11px] font-bold text-slate-700">Size kaise naapein?</summary>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <BoxDiagram />
          <ol className="list-decimal space-y-1 pl-5 text-[11px] font-medium text-slate-600">
            <li>Product ko usi packing me rakho jisme courier ko doge (dabba / bag), phir tolo. Wahi weight likho.</li>
            <li><b>Length</b> = packing ki sabse lambi side. <b>Width</b> = uske saamne wali chhoti side.</li>
            <li><b>Height</b> = packing ki oonchai (zameen se upar tak).</li>
            <li>Tape se naapo. Inch me naapa hai to upar &quot;inch&quot; dabao, hum apne aap cm bana denge.</li>
            <li>Kam likhoge to courier baad me naap kar extra charge lagayega, wo aapke payout se katega.</li>
          </ol>
        </div>
      </details>
    </div>
  );
}

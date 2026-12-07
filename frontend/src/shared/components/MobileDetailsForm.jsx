import React from "react";
import { cn } from "@/lib/utils";
import { Plus, Trash2 } from "lucide-react";
import { REFURBISHED_GRADES, TEMPLATES, getSpec, orderMobileSpecs, setSpec } from "@/shared/utils/productTemplates";
import { iconForSpec } from "@/shared/utils/specIcons";

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/10";
const label = "text-xs font-bold text-slate-700";
const FIXED_KEYS = new Set(TEMPLATES.mobile.specFields.map((f) => f.key.toLowerCase()));

/**
 * Key details of a mobile phone (display, camera, battery ...) and, for a refurbished phone, its condition.
 * Works on the product form state: formData.specifications, formData.conditionType, formData.refurbishedDetails.
 */
export default function MobileDetailsForm({ formData, setFormData }) {
  const refurbished = formData.conditionType === "refurbished";
  const details = formData.refurbishedDetails || {};
  const setDetail = (patch) => setFormData((prev) => ({ ...prev, refurbishedDetails: { ...(prev.refurbishedDetails || {}), ...patch } }));

  // Details the seller added by hand = every detail that is not one of the fixed boxes above.
  const specs = Array.isArray(formData.specifications) ? formData.specifications : [];
  const seenFixed = new Set();
  const extras = [];
  specs.forEach((spec, index) => {
    const k = String(spec?.key || "").trim().toLowerCase();
    if (FIXED_KEYS.has(k) && !seenFixed.has(k)) seenFixed.add(k); // this one belongs to a fixed box above
    else extras.push({ spec, index });
  });
  const changeExtra = (index, patch) =>
    setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const removeExtra = (index) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).filter((_, i) => i !== index) }));
  const addExtra = () => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }));

  return (
    <div className="space-y-5" data-testid="mobile-details">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div>
          <h4 className="text-sm font-black text-slate-900">Key details of the mobile</h4>
          <p className="text-xs text-slate-500 mt-0.5">Customers read these first. Fields with * are needed.</p>
        </div>
        {TEMPLATES.mobile.specFields.map((f) => {
          const Icon = iconForSpec(f.key);
          return (
            <div key={f.key} className="space-y-1.5">
              <label className={cn(label, "flex items-center gap-1.5")}>
                <Icon size={14} className="text-primary shrink-0" aria-hidden="true" />
                <span>
                  {f.label}
                  {f.required && <span className="text-rose-500"> *</span>}
                </span>
              </label>
              <input
                value={getSpec(formData.specifications, f.key)}
                onChange={(e) => setFormData((prev) => ({ ...prev, specifications: orderMobileSpecs(setSpec(prev.specifications, f.key, e.target.value)) }))}
                placeholder={f.placeholder}
                maxLength={200}
                data-testid={`spec-${f.key}`}
                className={field}
              />
            </div>
          );
        })}

        {/* More key details, written by the seller (name + value). Shown to the customer after the ones above. */}
        <div className="border-t border-dashed border-slate-200 pt-4 space-y-3" data-testid="extra-specs">
          <div>
            <h5 className="text-xs font-black text-slate-900">More key details (optional)</h5>
            <p className="text-[11px] text-slate-500 mt-0.5">Want to tell more? Add your own detail, for example Fingerprint sensor: Yes.</p>
          </div>
          {extras.map(({ spec, index }, n) => {
            const Icon = iconForSpec(spec.key);
            const clash = FIXED_KEYS.has(String(spec.key || "").trim().toLowerCase());
            return (
              <div key={index} className="space-y-1" data-testid={`extra-spec-${n}`}>
                <div className="grid grid-cols-[2.25rem_1fr_2.25rem] sm:grid-cols-[2.25rem_1fr_1.4fr_2.25rem] items-center gap-2">
                  <span className="h-9 w-9 shrink-0 rounded-lg bg-sky-50 text-primary flex items-center justify-center" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <input
                    value={spec.key ?? ""}
                    onChange={(e) => changeExtra(index, { key: e.target.value })}
                    placeholder="Detail name, e.g. Fingerprint"
                    maxLength={60}
                    data-testid={`extra-spec-key-${n}`}
                    className={cn(field, "py-2.5 min-w-0")}
                  />
                  <input
                    value={spec.value ?? ""}
                    onChange={(e) => changeExtra(index, { value: e.target.value })}
                    placeholder="Value, e.g. In-display"
                    maxLength={200}
                    data-testid={`extra-spec-value-${n}`}
                    className={cn(field, "py-2.5 min-w-0 col-span-3 order-last sm:col-span-1 sm:order-none")}
                  />
                  <button
                    type="button"
                    onClick={() => removeExtra(index)}
                    title="Remove this detail"
                    aria-label="Remove this detail"
                    data-testid={`extra-spec-remove-${n}`}
                    className="h-9 w-9 shrink-0 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                {clash && <p className="text-[11px] text-rose-600 pl-11">This detail is already filled above. Please use a different name.</p>}
              </div>
            );
          })}
          <button
            type="button"
            onClick={addExtra}
            data-testid="extra-spec-add"
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-primary/50 bg-primary/5 px-3.5 py-2 text-xs font-extrabold text-primary hover:bg-primary/10"
          >
            <Plus size={14} /> Add key detail
          </button>
        </div>
      </section>

      {refurbished && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-4" data-testid="refurbished-details">
          <div>
            <h4 className="text-sm font-black text-slate-900">Refurbished mobile</h4>
            <p className="text-xs text-slate-500 mt-0.5">Tell the customer the truth about the phone. It builds trust.</p>
          </div>

          <div className="space-y-2">
            <label className={label}>
              Condition <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {REFURBISHED_GRADES.map((g) => {
                const on = details.grade === g.value;
                return (
                  <button
                    key={g.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDetail({ grade: g.value })}
                    data-testid={`grade-${g.value}`}
                    className={cn(
                      "text-left rounded-xl border-2 bg-white px-3.5 py-3 cursor-pointer",
                      on ? "border-primary bg-primary/5" : "border-slate-200",
                    )}
                  >
                    <span className="block text-sm font-extrabold text-slate-900">{g.label}</span>
                    <span className="block text-xs text-slate-500 mt-0.5">{g.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={label}>
                Warranty (months) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                max="60"
                inputMode="numeric"
                value={details.warrantyMonths ?? ""}
                onChange={(e) => setDetail({ warrantyMonths: e.target.value })}
                placeholder="6"
                data-testid="refurb-warranty"
                className={field}
              />
              <p className="text-[11px] text-slate-500">Write 0 if there is no warranty.</p>
            </div>
            <div className="space-y-1.5">
              <label className={label}>Battery health (%)</label>
              <input
                type="number"
                min="1"
                max="100"
                inputMode="numeric"
                value={details.batteryHealth ?? ""}
                onChange={(e) => setDetail({ batteryHealth: e.target.value })}
                placeholder="89 (optional)"
                data-testid="refurb-battery"
                className={field}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className={label}>IMEI number</label>
            <input
              inputMode="numeric"
              value={details.imeiNumber ?? ""}
              onChange={(e) => setDetail({ imeiNumber: e.target.value.replace(/\D/g, "").slice(0, 15) })}
              placeholder="15 digits (optional)"
              data-testid="refurb-imei"
              className={field}
            />
          </div>
        </section>
      )}
    </div>
  );
}

import React from "react";
import ThemedSelect from "./ThemedSelect";
import { cn } from "@/lib/utils";
import { Plus, Trash2 } from "lucide-react";
import { getSpec, setSpec } from "@/shared/utils/productTemplates";
import { iconForSpec } from "@/shared/utils/specIcons";

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/10";
const label = "text-xs font-bold text-slate-700";
const keyOf = (v) => String(v == null ? "" : v).trim().toLowerCase();

/**
 * Details of a product of a header whose form was built by the admin (Form Builder).
 * `template.customFields` = [{ label, type: text | dropdown | yesno, options, required }].
 * The answers are saved in formData.specifications (name = the field name), so the customer sees them in "More Details".
 * Below the fields the seller can still add details of his own.
 */
export default function CustomDetailsForm({ template, formData, setFormData }) {
  const fields = template?.customFields || [];
  const fixed = new Set(fields.map((f) => keyOf(f.label)));
  const setValue = (name, value) => setFormData((prev) => ({ ...prev, specifications: setSpec(prev.specifications, name, value) }));

  // details the seller added by hand = every detail that is not one of the fields above
  const specs = Array.isArray(formData.specifications) ? formData.specifications : [];
  const seen = new Set();
  const extras = [];
  specs.forEach((spec, index) => {
    const k = keyOf(spec?.key);
    if (fixed.has(k) && !seen.has(k)) seen.add(k);
    else extras.push({ spec, index });
  });
  const changeExtra = (index, patch) =>
    setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const removeExtra = (index) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).filter((_, i) => i !== index) }));
  const addExtra = () => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }));

  return (
    <div className="space-y-5" data-testid="custom-details">
      {fields.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
          <div>
            <h4 className="text-sm font-black text-slate-900">Key details of the product</h4>
            <p className="text-xs text-slate-500 mt-0.5">Customers read these on the product page. Fields with * are needed.</p>
          </div>
          {fields.map((f, n) => {
            const Icon = iconForSpec(f.label);
            const value = getSpec(formData.specifications, f.label);
            return (
              <div key={f.label} className="space-y-1.5" data-testid={`custom-field-${n}`}>
                <label className={cn(label, "flex items-center gap-1.5")}>
                  <Icon size={14} className="text-primary shrink-0" aria-hidden="true" />
                  <span>
                    {f.label}
                    {f.required && <span className="text-rose-500"> *</span>}
                  </span>
                </label>
                {f.type === "dropdown" || f.type === "yesno" ? (
                  <ThemedSelect value={value} onChange={(e) => setValue(f.label, e.target.value)} data-testid={`custom-input-${n}`} className={field}>
                    <option value="">{f.required ? "Select" : "Not said"}</option>
                    {(f.type === "yesno" ? ["Yes", "No"] : f.options).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </ThemedSelect>
                ) : (
                  <input value={value} onChange={(e) => setValue(f.label, e.target.value)} maxLength={200} data-testid={`custom-input-${n}`} className={field} />
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3" data-testid="extra-specs">
        <div>
          <h5 className="text-xs font-black text-slate-900">More details (optional)</h5>
          <p className="text-[11px] text-slate-500 mt-0.5">Want to tell more? Add your own detail, for example Warranty: 1 year.</p>
        </div>
        {extras.map(({ spec, index }, n) => {
          const Icon = iconForSpec(spec.key);
          const clash = fixed.has(keyOf(spec.key));
          return (
            <div key={index} className="space-y-1" data-testid={`extra-spec-${n}`}>
              <div className="grid grid-cols-[2.25rem_1fr_2.25rem] sm:grid-cols-[2.25rem_1fr_1.4fr_2.25rem] items-center gap-2">
                <span className="h-9 w-9 shrink-0 rounded-lg bg-sky-50 text-primary flex items-center justify-center" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <input
                  value={spec.key ?? ""}
                  onChange={(e) => changeExtra(index, { key: e.target.value })}
                  placeholder="Detail name"
                  maxLength={60}
                  data-testid={`extra-spec-key-${n}`}
                  className={cn(field, "py-2.5 min-w-0")}
                />
                <input
                  value={spec.value ?? ""}
                  onChange={(e) => changeExtra(index, { value: e.target.value })}
                  placeholder="Value"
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
          className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/10"
        >
          <Plus size={14} /> Add a detail
        </button>
      </section>
    </div>
  );
}

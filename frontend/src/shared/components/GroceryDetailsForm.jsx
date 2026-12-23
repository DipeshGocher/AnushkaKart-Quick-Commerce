import React from "react";
import ThemedSelect from "./ThemedSelect";
import { cn } from "@/lib/utils";
import { Calendar, FileBadge, Plus, Trash2 } from "lucide-react";
import { GROCERY_FIXED_KEYS, TEMPLATES, dateInputToLabel, dateLabelToInput, getSpec, setSpec } from "@/shared/utils/productTemplates";
import { iconForSpec } from "@/shared/utils/specIcons";

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/10";
const label = "text-xs font-bold text-slate-700";

function Label({ icon: Icon, children }) {
  return (
    <label className={cn(label, "flex items-center gap-1.5")}>
      <Icon size={14} className="text-primary shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </label>
  );
}

/**
 * Key details of a grocery product. They show in "More Details" on the product page, each with a picture that is
 * chosen from its name (like the mobile key details). All optional. Below them the seller can add details of their own.
 * Works on formData.specifications, formData.shelfLife and formData.fssaiLicense (country of origin is India by default).
 */
export default function GroceryDetailsForm({ formData, setFormData }) {
  const setSpecValue = (key, value) => setFormData((prev) => ({ ...prev, specifications: setSpec(prev.specifications, key, value) }));
  const setPlain = (key, value) => setFormData((prev) => ({ ...prev, [key]: value }));

  // Details the seller added by hand = every detail that is not one of the fixed boxes.
  const specs = Array.isArray(formData.specifications) ? formData.specifications : [];
  const seenFixed = new Set();
  const extras = [];
  specs.forEach((spec, index) => {
    const k = String(spec?.key || "").trim().toLowerCase();
    if (GROCERY_FIXED_KEYS.has(k) && !seenFixed.has(k)) seenFixed.add(k);
    else extras.push({ spec, index });
  });
  const changeExtra = (index, patch) =>
    setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const removeExtra = (index) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).filter((_, i) => i !== index) }));
  const addExtra = () => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }));

  const shelfOptions = TEMPLATES.grocery.shelfLifeOptions;
  const shelf = String(formData.shelfLife || "");
  const shelfKnown = shelfOptions.includes(shelf);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4" data-testid="grocery-details">
      <div>
        <h4 className="text-sm font-black text-slate-900">Key details of the product</h4>
        <p className="text-xs text-slate-500 mt-0.5">Customers read these on the product page. All are optional, fill what you know.</p>
      </div>

      {TEMPLATES.grocery.specFields.map((f) => {
        const Icon = iconForSpec(f.key);
        return (
          <div key={f.key} className="space-y-1.5">
            <Label icon={Icon}>{f.label}</Label>
            {f.kind === "date" ? (
              <input
                type="date"
                value={dateLabelToInput(getSpec(formData.specifications, f.key))}
                onChange={(e) => setSpecValue(f.key, dateInputToLabel(e.target.value))}
                data-testid={`spec-${f.key}`}
                className={field}
              />
            ) : f.kind === "choice" ? (
              <ThemedSelect value={getSpec(formData.specifications, f.key)} onChange={(e) => setSpecValue(f.key, e.target.value)} data-testid={`spec-${f.key}`} className={field}>
                <option value="">Not said</option>
                {f.choices.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </ThemedSelect>
            ) : (
              <input
                value={getSpec(formData.specifications, f.key)}
                onChange={(e) => setSpecValue(f.key, e.target.value)}
                placeholder={f.placeholder}
                maxLength={200}
                data-testid={`spec-${f.key}`}
                className={field}
              />
            )}
          </div>
        );
      })}

      <div className="space-y-1.5">
        <Label icon={Calendar}>Shelf life (how long it stays good)</Label>
        <ThemedSelect value={shelf} onChange={(e) => setPlain("shelfLife", e.target.value)} data-testid="shelf-life" className={field}>
          <option value="">Not said</option>
          {!shelfKnown && shelf ? <option value={shelf}>{shelf}</option> : null}
          {shelfOptions.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </ThemedSelect>
      </div>

      <div className="space-y-1.5">
        <Label icon={FileBadge}>FSSAI license number</Label>
        <input value={formData.fssaiLicense || ""} onChange={(e) => setPlain("fssaiLicense", e.target.value)} placeholder="14 digit number, e.g. 10012345678901" maxLength={30} data-testid="fssai" className={field} />
      </div>

      {/* More details written by the seller (name + value). Shown to the customer after the ones above. */}
      <div className="border-t border-dashed border-slate-200 pt-4 space-y-3" data-testid="extra-specs">
        <div>
          <h5 className="text-xs font-black text-slate-900">More details (optional)</h5>
          <p className="text-[11px] text-slate-500 mt-0.5">Want to tell more? Add your own detail, for example Flavour: Masala.</p>
        </div>
        {extras.map(({ spec, index }, n) => {
          const Icon = iconForSpec(spec.key);
          const clash = GROCERY_FIXED_KEYS.has(String(spec.key || "").trim().toLowerCase());
          return (
            <div key={index} className="space-y-1" data-testid={`extra-spec-${n}`}>
              <div className="grid grid-cols-[2.25rem_1fr_2.25rem] sm:grid-cols-[2.25rem_1fr_1.4fr_2.25rem] items-center gap-2">
                <span className="h-9 w-9 shrink-0 rounded-lg bg-sky-50 text-primary flex items-center justify-center" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <input
                  value={spec.key ?? ""}
                  onChange={(e) => changeExtra(index, { key: e.target.value })}
                  placeholder="Detail name, e.g. Flavour"
                  maxLength={60}
                  data-testid={`extra-spec-key-${n}`}
                  className={cn(field, "py-2.5 min-w-0")}
                />
                <input
                  value={spec.value ?? ""}
                  onChange={(e) => changeExtra(index, { value: e.target.value })}
                  placeholder="Value, e.g. Masala"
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
          <Plus size={14} /> Add detail
        </button>
      </div>
    </section>
  );
}

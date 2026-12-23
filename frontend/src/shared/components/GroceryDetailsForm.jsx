import React from "react";
import ThemedSelect from "./ThemedSelect";
import { TEMPLATES, getSpec, setSpec } from "@/shared/utils/productTemplates";

const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/10";
const label = "text-xs font-bold text-slate-700";

/**
 * Small key details of a grocery product (type, pack of, veg / non-veg, organic, perishable, ingredients).
 * All optional; they show as "Product highlights" on the product page. Works on formData.specifications
 * (other details of the product are left as they are).
 */
export default function GroceryDetailsForm({ formData, setFormData }) {
  const set = (key, value) => setFormData((prev) => ({ ...prev, specifications: setSpec(prev.specifications, key, value) }));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4" data-testid="grocery-details">
      <div>
        <h4 className="text-sm font-black text-slate-900">Product highlights</h4>
        <p className="text-xs text-slate-500 mt-0.5">Optional. Customers read these on the product page.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {TEMPLATES.grocery.specFields.map((f) => (
          <div key={f.key} className={f.key === "Ingredients" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
            <label className={label}>{f.label}</label>
            {f.kind === "choice" ? (
              <ThemedSelect value={getSpec(formData.specifications, f.key)} onChange={(e) => set(f.key, e.target.value)} data-testid={`spec-${f.key}`} className={field}>
                <option value="">Not said</option>
                {f.choices.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </ThemedSelect>
            ) : (
              <input
                value={getSpec(formData.specifications, f.key)}
                onChange={(e) => set(f.key, e.target.value)}
                placeholder={f.placeholder}
                maxLength={200}
                data-testid={`spec-${f.key}`}
                className={field}
              />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import ThemedSelect from "@shared/components/ThemedSelect";
import { adminApi } from "../../services/adminApi";
import { FormCard, inputClass } from "../../components/categories/CategoryFormParts";
import { invalidateCache } from "@core/api/dedupe";

const MAX_FIELDS = 20;
const MAX_OPTIONS = 3;

const FIELD_TYPES = [
  { value: "text", label: "Text box" },
  { value: "dropdown", label: "Dropdown list" },
  { value: "yesno", label: "Yes / No" },
];

// Ready forms to start from. Nothing is saved until the admin presses Save.
const READY_FORMS = [
  {
    id: "laptop",
    label: "Laptop",
    fields: [
      { label: "Processor", type: "text", required: true },
      { label: "Screen size", type: "dropdown", options: "13 inch, 14 inch, 15.6 inch, 17 inch", required: true },
      { label: "Operating system", type: "dropdown", options: "Windows 11, macOS, Linux, No OS", required: false },
      { label: "Touch screen", type: "yesno", required: false },
      { label: "Warranty", type: "text", required: false },
    ],
    variantOptions: [
      { name: "RAM", values: "4 GB, 8 GB, 16 GB, 32 GB", hasImages: false },
      { name: "SSD", values: "256 GB, 512 GB, 1 TB", hasImages: false },
      { name: "Color", values: "Black, Silver, Grey", hasImages: true },
    ],
  },
  {
    id: "accessory",
    label: "Accessories",
    fields: [
      { label: "Compatible with", type: "text", required: false },
      { label: "Material", type: "text", required: false },
      { label: "Wireless", type: "yesno", required: false },
      { label: "Warranty", type: "text", required: false },
    ],
    variantOptions: [{ name: "Color", values: "Black, White, Blue", hasImages: true }],
  },
  {
    id: "clothing",
    label: "Clothing",
    fields: [
      { label: "Fabric", type: "text", required: true },
      { label: "Fit", type: "dropdown", options: "Regular, Slim, Loose", required: false },
      { label: "Washing", type: "dropdown", options: "Machine wash, Hand wash, Dry clean", required: false },
    ],
    variantOptions: [
      { name: "Size", values: "S, M, L, XL", hasImages: false },
      { name: "Color", values: "Black, White, Blue, Red", hasImages: true },
    ],
  },
];

const messageOf = (err, fallback) => err?.response?.data?.message || fallback;
const commaText = (list) => (Array.isArray(list) ? list.join(", ") : "");
const toList = (text) =>
  String(text || "")
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean);

// the saved form -> what the page edits (choices and values as one comma text)
const toEditable = (form) => ({
  title: form?.title || "",
  fields: (form?.fields || []).map((f) => ({ label: f.label, type: f.type, options: commaText(f.options), required: f.required === true })),
  variantOptions: (form?.variantOptions || []).map((a) => ({ name: a.name, values: commaText(a.values), hasImages: a.hasImages === true })),
});

const FORM_NAME = { mobile: "the built-in Mobile form", grocery: "the built-in Grocery form", custom: "a custom form", standard: "the Normal form" };

/**
 * Form Builder: the admin designs page 2 (product details) and page 3 (variants) of "Add Product" for one header category.
 * Page 1 (category) and page 4 (packing) never change. The seller sees the form as soon as it is saved.
 */
export default function ProductFormBuilder() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [headers, setHeaders] = useState([]);
  const [loading, setLoading] = useState(true);
  const headerId = params.get("header") || "";
  const header = useMemo(() => headers.find((h) => String(h._id) === headerId) || null, [headers, headerId]);

  const [draft, setDraft] = useState({ title: "", fields: [], variantOptions: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadHeaders = useCallback(async () => {
    try {
      const res = await adminApi.getCategories({ type: "header", catalogType: "all", page: 1, limit: 200 });
      const items = res.data?.result?.items;
      setHeaders((Array.isArray(items) ? items : []).filter((h) => String(h.slug).toLowerCase() !== "all"));
    } catch (err) {
      toast.error(messageOf(err, "Could not load the header categories."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadHeaders();
  }, [loadHeaders]);

  // when another header is chosen (or the list reloads) show the form that header has now
  useEffect(() => {
    setError("");
    setDraft(toEditable(header?.customForm));
  }, [header]);

  const formKind = header ? (header.productFormType === "custom" && header.customForm ? "custom" : header.productFormType === "mobile" || header.productFormType === "grocery" ? header.productFormType : "standard") : "";

  const setField = (i, patch) => setDraft((d) => ({ ...d, fields: d.fields.map((f, n) => (n === i ? { ...f, ...patch } : f)) }));
  const setOption = (i, patch) => setDraft((d) => ({ ...d, variantOptions: d.variantOptions.map((a, n) => (n === i ? { ...a, ...patch } : a)) }));
  const loadReady = (ready) => {
    setError("");
    setDraft((d) => ({ title: d.title || ready.label, fields: ready.fields.map((f) => ({ options: "", ...f })), variantOptions: ready.variantOptions.map((a) => ({ ...a })) }));
  };

  const save = async () => {
    setError("");
    if (!draft.title.trim()) {
      setError("Please give the form a name (Form name, at the top).");
      return;
    }
    const body = {
      title: draft.title,
      fields: draft.fields.map((f) => ({ label: f.label, type: f.type, options: toList(f.options), required: f.required })),
      variantOptions: draft.variantOptions.map((a) => ({ name: a.name, values: toList(a.values), hasImages: a.hasImages })),
    };
    setSaving(true);
    try {
      const res = await adminApi.saveProductForm(headerId, body);
      invalidateCache("/admin/categories");
      toast.success(res.data?.message || "The form is saved.");
      await loadHeaders();
    } catch (err) {
      setError(messageOf(err, "The form could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove the custom form of "${header?.name}"? Sellers will get the Normal form again. Products already added stay as they are.`)) return;
    setSaving(true);
    try {
      const res = await adminApi.removeProductForm(headerId);
      invalidateCache("/admin/categories");
      toast.success(res.data?.message || "The custom form is removed.");
      await loadHeaders();
    } catch (err) {
      setError(messageOf(err, "The form could not be removed."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-24" data-testid="form-builder">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => navigate("/admin/categories/header")}
          className="mt-1 rounded-lg border border-gray-300 bg-white p-2 text-gray-600 hover:bg-gray-50"
          aria-label="Back to Header Categories"
          data-testid="builder-back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Product Form Builder</h1>
          <p className="mt-1 text-sm text-gray-500">
            Choose a header category, then design what the seller fills on Add Product page 2 (Details) and page 3 (Variants). Page 1 (Category) and page 4 (Packing) stay the same.
          </p>
        </div>
      </div>

      <FormCard title="1. Header category" hint="This form is used only by sellers adding a product in this header category.">
        <ThemedSelect
          value={headerId}
          onChange={(e) => setParams(e.target.value ? { header: e.target.value } : {})}
          data-testid="builder-header"
          className={inputClass}
        >
          <option value="">{loading ? "Loading..." : "Choose a header category"}</option>
          {headers.map((h) => (
            <option key={h._id} value={h._id}>{h.name}</option>
          ))}
        </ThemedSelect>
        {header && (
          <p className="text-xs text-gray-600" data-testid="builder-current">
            Now this category uses <b>{formKind === "custom" && header.customForm.title ? `the form "${header.customForm.title}"` : FORM_NAME[formKind]}</b>.
            {formKind === "mobile" || formKind === "grocery" ? " If you save a form below, it replaces the built-in form." : ""}
          </p>
        )}
        {header && (
          <label className="mt-3 block">
            <span className="mb-1 block text-sm font-bold text-gray-700">Form name</span>
            <input
              value={draft.title}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="Who is this form for? e.g. Mobile Accessories"
              maxLength={40}
              data-testid="builder-title"
              className={inputClass}
            />
          </label>
        )}
      </FormCard>

      {header && (
        <>
          <FormCard title="Start from a ready form (optional)" hint="Pick one and change it as you like. Nothing is saved until you press Save.">
            <div className="flex flex-wrap gap-2">
              {READY_FORMS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => loadReady(r)}
                  data-testid={`ready-${r.id}`}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </FormCard>

          <FormCard title="2. Page 2 - Product details" hint="The fields the seller fills about the product. The customer reads them in More Details on the product page.">
            <div className="space-y-3">
              {draft.fields.length === 0 && <p className="text-sm text-gray-500">No fields yet. A form can also have no detail fields.</p>}
              {draft.fields.map((f, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3" data-testid={`field-${i}`}>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_13rem_auto_auto] sm:items-center">
                    <input
                      value={f.label}
                      onChange={(e) => setField(i, { label: e.target.value })}
                      placeholder="Field name, e.g. Processor"
                      maxLength={40}
                      data-testid={`field-name-${i}`}
                      className={inputClass}
                    />
                    <ThemedSelect value={f.type} onChange={(e) => setField(i, { type: e.target.value })} data-testid={`field-type-${i}`} className={inputClass}>
                      {FIELD_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </ThemedSelect>
                    <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                      <input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} data-testid={`field-required-${i}`} className="h-4 w-4" />
                      Must fill
                    </label>
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, fields: d.fields.filter((_, n) => n !== i) }))}
                      data-testid={`field-remove-${i}`}
                      className="justify-self-end rounded-lg p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove this field"
                      title="Remove this field"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {f.type === "dropdown" && (
                    <input
                      value={f.options}
                      onChange={(e) => setField(i, { options: e.target.value })}
                      placeholder="Choices, separated by comma: Small, Medium, Large"
                      data-testid={`field-options-${i}`}
                      className={inputClass}
                    />
                  )}
                </div>
              ))}
              {draft.fields.length < MAX_FIELDS && (
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, fields: [...d.fields, { label: "", type: "text", options: "", required: false }] }))}
                  data-testid="add-field"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-blue-400 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-4 w-4" /> Add field
                </button>
              )}
            </div>
          </FormCard>

          <FormCard title="3. Page 3 - Variants" hint="The titles of the variant options (like RAM, Storage, Size). The seller makes one card for each version and fills its price and stock.">
            <div className="space-y-3">
              {draft.variantOptions.length === 0 && <p className="text-sm font-semibold text-amber-700">Add at least one variant option.</p>}
              {draft.variantOptions.map((a, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3" data-testid={`option-${i}`}>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-center">
                    <input
                      value={a.name}
                      onChange={(e) => setOption(i, { name: e.target.value })}
                      placeholder="Title, e.g. RAM"
                      maxLength={40}
                      data-testid={`option-name-${i}`}
                      className={inputClass}
                    />
                    <input
                      value={a.values}
                      onChange={(e) => setOption(i, { values: e.target.value })}
                      placeholder="Values to pick from, separated by comma: 8 GB, 16 GB"
                      data-testid={`option-values-${i}`}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, variantOptions: d.variantOptions.filter((_, n) => n !== i) }))}
                      data-testid={`option-remove-${i}`}
                      className="justify-self-end rounded-lg p-2 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove this option"
                      title="Remove this option"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                    <input
                      type="checkbox"
                      checked={a.hasImages}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, variantOptions: d.variantOptions.map((x, n) => ({ ...x, hasImages: n === i ? e.target.checked : false })) }))
                      }
                      data-testid={`option-photos-${i}`}
                      className="h-4 w-4"
                    />
                    Seller adds photos for each {a.name.trim() || "value"} (use this for Color)
                  </label>
                </div>
              ))}
              {draft.variantOptions.length < MAX_OPTIONS && (
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, variantOptions: [...d.variantOptions, { name: "", values: "", hasImages: false }] }))}
                  data-testid="add-option"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-blue-400 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100"
                >
                  <Plus className="h-4 w-4" /> Add variant option
                </button>
              )}
              <p className="text-xs text-gray-500">The seller can also type a value that is not in your list. Only one option can have photos.</p>
            </div>
          </FormCard>

          {error && (
            <p role="alert" data-testid="builder-error" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              data-testid="builder-save"
              className="rounded-xl bg-black px-6 py-2.5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save form"}
            </button>
            {formKind === "custom" && (
              <button
                type="button"
                onClick={remove}
                disabled={saving}
                data-testid="builder-remove"
                className="rounded-xl border border-rose-300 bg-white px-5 py-2.5 text-sm font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                Remove custom form
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

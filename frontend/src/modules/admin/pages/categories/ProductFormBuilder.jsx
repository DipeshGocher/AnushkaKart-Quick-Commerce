import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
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
  name: form?.name || "",
  fields: (form?.fields || []).map((f) => ({ label: f.label, type: f.type, options: commaText(f.options), required: f.required === true })),
  variantOptions: (form?.variantOptions || []).map((a) => ({ name: a.name, values: commaText(a.values), hasImages: a.hasImages === true })),
});

// what changes for the seller when the built-in Mobile / Grocery form is changed
const OWN_SCREEN_NOTE = {
  mobile: "This is the built-in Mobile form. If you change its details or variants and save, sellers get the Form Builder screen: the New / Refurbished choice and the compulsory brand are not asked any more.",
  grocery: "This is the built-in Grocery form. If you change its details or variants and save, sellers get the Form Builder screen: the pack size boxes (number + g / kg), the date picker and \"not returnable by default\" do not apply any more.",
};

const summary = (items, key) => {
  if (!items?.length) return "none";
  const names = items.map((x) => x[key]);
  return names.length > 4 ? `${names.slice(0, 4).join(", ")} +${names.length - 4} more` : names.join(", ");
};

function PageHeading({ title, text, onBack, backLabel, children }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <button
        type="button"
        onClick={onBack}
        className="mt-1 rounded-lg border border-gray-300 bg-white p-2 text-gray-600 hover:bg-gray-50"
        aria-label={backLabel}
        data-testid="builder-back"
      >
        <ArrowLeft className="h-4 w-4" />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold text-gray-800">{title}</h1>
        <p className="mt-1 text-sm text-gray-500">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** Create (form = null) or change one row of the list. */
function FormEditor({ form, onDone, onCancel }) {
  const [draft, setDraft] = useState(() => toEditable(form));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const setField = (i, patch) => setDraft((d) => ({ ...d, fields: d.fields.map((f, n) => (n === i ? { ...f, ...patch } : f)) }));
  const setOption = (i, patch) => setDraft((d) => ({ ...d, variantOptions: d.variantOptions.map((a, n) => (n === i ? { ...a, ...patch } : a)) }));
  const loadReady = (ready) => {
    setError("");
    setDraft((d) => ({ name: d.name || ready.label, fields: ready.fields.map((f) => ({ options: "", ...f })), variantOptions: ready.variantOptions.map((a) => ({ ...a })) }));
  };

  const run = async (request, fallback) => {
    setSaving(true);
    try {
      const res = await request();
      invalidateCache("/admin/categories");
      toast.success(res.data?.message || "Done");
      await onDone();
    } catch (err) {
      setError(messageOf(err, fallback));
      setSaving(false);
    }
  };

  const save = () => {
    setError("");
    if (!draft.name.trim()) {
      setError("Please give the form a name (Form name, at the top).");
      return;
    }
    const body = {
      name: draft.name,
      fields: draft.fields.map((f) => ({ label: f.label, type: f.type, options: toList(f.options), required: f.required })),
      variantOptions: draft.variantOptions.map((a) => ({ name: a.name, values: toList(a.values), hasImages: a.hasImages })),
    };
    run(() => (form ? adminApi.updateProductForm(form._id, body) : adminApi.createProductForm(body)), "The form could not be saved. Please try again.");
  };

  const restore = () => {
    if (!window.confirm(`Bring back the original "${form.name}"? Your changes to its details and variants are removed.`)) return;
    run(() => adminApi.restoreProductForm(form._id), "The form could not be brought back.");
  };

  return (
    <>
      <PageHeading
        title={form ? "Edit form" : "Create form"}
        text="Design what the seller fills on Add Product page 2 (Details) and page 3 (Variants). Page 1 (Category) and page 4 (Packing) stay the same."
        onBack={onCancel}
        backLabel="Back to the list of forms"
      />

      <FormCard title="Form name" hint="You will see this name when you choose the form in a header category.">
        <input
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          placeholder="e.g. Mobile Accessories"
          maxLength={40}
          data-testid="builder-title"
          className={inputClass}
        />
        {form?.usedBy?.length > 0 && (
          <p className="text-xs font-semibold text-gray-600">Used in: {form.usedBy.join(", ")}. Your changes apply to all of them.</p>
        )}
      </FormCard>

      {form?.ownScreen && (
        <p data-testid="builder-own-screen" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          {OWN_SCREEN_NOTE[form.kind]} You can bring the original back at any time.
        </p>
      )}

      {!form && (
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
      )}

      <FormCard title="Page 2 - Product details" hint="The fields the seller fills about the product. The customer reads them in More Details on the product page.">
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

      <FormCard title="Page 3 - Variants" hint="The titles of the variant options (like RAM, Storage, Size). The seller makes one card for each version and fills its price and stock.">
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
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
        {form?.changed && (
          <button
            type="button"
            onClick={restore}
            disabled={saving}
            data-testid="builder-restore"
            className="rounded-xl border border-amber-300 bg-white px-5 py-2.5 text-sm font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
          >
            Bring back the original
          </button>
        )}
      </div>
    </>
  );
}

/**
 * Form Builder: a list of named "Add Product" forms (page 2 details + page 3 variants). A form is made here on its
 * own; a header category then chooses one of them, and one form can serve many categories.
 */
export default function ProductFormBuilder() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState({ forms: [], removed: [] });
  const [loading, setLoading] = useState(true);
  const openId = params.get("form") || "";
  const open = openId && openId !== "new" ? list.forms.find((f) => f._id === openId) || null : null;

  const load = useCallback(async () => {
    try {
      const res = await adminApi.listProductForms();
      setList({ forms: res.data?.result?.forms || [], removed: res.data?.result?.removed || [] });
    } catch (err) {
      toast.error(messageOf(err, "Could not load the forms."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const showList = () => setParams({});
  const act = async (request, fallback) => {
    try {
      const res = await request();
      invalidateCache("/admin/categories");
      toast.success(res.data?.message || "Done");
      await load();
    } catch (err) {
      toast.error(messageOf(err, fallback));
    }
  };

  const remove = (f) => {
    const used = f.usedBy.length ? ` These categories will use the Normal form: ${f.usedBy.join(", ")}.` : "";
    if (!window.confirm(`Delete the form "${f.name}"?${used} Products already added stay as they are.`)) return;
    act(() => adminApi.deleteProductForm(f._id), "The form could not be deleted.");
  };

  const editing = !loading && (openId === "new" || Boolean(open));

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-24" data-testid="form-builder">
      {editing ? (
        <FormEditor
          key={openId}
          form={open}
          onCancel={showList}
          onDone={async () => {
            await load();
            showList();
          }}
        />
      ) : (
        <>
          <PageHeading
            title="Product Forms"
            text="Make your forms here. Then choose a form in a header category (Add Product form). One form can be used in many categories."
            onBack={() => navigate("/admin/categories/header")}
            backLabel="Back to Header Categories"
          >
            <button
              type="button"
              onClick={() => setParams({ form: "new" })}
              data-testid="create-form"
              className="inline-flex items-center gap-1.5 rounded-xl bg-black px-4 py-2.5 text-sm font-bold text-white hover:bg-gray-800"
            >
              <Plus className="h-4 w-4" /> Create form
            </button>
          </PageHeading>

          {loading && <p className="text-sm text-gray-500">Loading...</p>}
          {!loading && list.forms.length === 0 && <p className="text-sm text-gray-500">No forms yet. Press Create form.</p>}

          <ul className="space-y-3">
            {list.forms.map((f) => (
              <li key={f._id} data-testid="form-row" className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-[15px] font-extrabold text-gray-900 break-words">
                    {f.name}
                    {f.ownScreen && <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">Built-in</span>}
                    {f.changed && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">Changed</span>}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">Details: {summary(f.fields, "label")}</p>
                  <p className="text-xs text-gray-500">Variants: {summary(f.variantOptions, "name")}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-600">{f.usedBy.length ? `Used in: ${f.usedBy.join(", ")}` : "Not used in any category yet"}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setParams({ form: f._id })}
                  data-testid={`edit-${f.name}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50"
                >
                  <Pencil className="h-4 w-4" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => remove(f)}
                  data-testid={`delete-${f.name}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </li>
            ))}
          </ul>

          {list.removed.map((f) => (
            <p key={f._id} className="text-xs text-gray-500">
              &quot;{f.name}&quot; was deleted.{" "}
              <button type="button" onClick={() => act(() => adminApi.restoreProductForm(f._id), "The form could not be brought back.")} className="font-bold text-blue-600 underline">
                Bring it back
              </button>
            </p>
          ))}
        </>
      )}
    </div>
  );
}

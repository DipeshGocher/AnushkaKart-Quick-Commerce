import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, X, Upload, Search, Store, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../services/adminApi";
import { FormCard, FieldLabel, SwitchRow, inputClass } from "../components/categories/CategoryFormParts";
import { invalidateCache } from "@core/api/dedupe";

const slugOf = (value) =>
  String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

const EMPTY_FORM = {
  name: "",
  headerIds: [],
  storeName: "",
  slug: "",
  description: "",
  status: "active",
};

const messageOf = (err, fallback) => err?.response?.data?.message || fallback;

/**
 * Brand master: the admin makes each brand ONCE (name, logo, Brand Store) and says in which header categories
 * a seller may pick it. The customer gets one Brand Store page (/brand/<url>) with all products of the brand.
 */
const BrandManagement = () => {
  const [brands, setBrands] = useState([]);
  const [headers, setHeaders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [headerFilter, setHeaderFilter] = useState("");
  const [search, setSearch] = useState("");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [bannerFile, setBannerFile] = useState(null);
  const [bannerPreview, setBannerPreview] = useState("");
  const [removeBanner, setRemoveBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadBrands = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getBrands();
      setBrands(Array.isArray(res.data?.results) ? res.data.results : []);
    } catch (err) {
      toast.error(messageOf(err, "Could not load the brands."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBrands();
    (async () => {
      try {
        const res = await adminApi.getCategories({ type: "header", catalogType: "all", page: 1, limit: 200 });
        const items = res.data?.result?.items;
        setHeaders((Array.isArray(items) ? items : []).filter((h) => String(h.slug).toLowerCase() !== "all"));
      } catch (err) {
        toast.error(messageOf(err, "Could not load the header categories."));
      }
    })();
  }, [loadBrands]);

  const headerName = useMemo(() => {
    const map = new Map(headers.map((h) => [String(h._id), h.name]));
    return (id) => map.get(String(id)) || "";
  }, [headers]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brands.filter(
      (b) =>
        (!headerFilter || (b.headerIds || []).includes(headerFilter)) &&
        (!q || b.name.toLowerCase().includes(q) || String(b.storeName || "").toLowerCase().includes(q)),
    );
  }, [brands, headerFilter, search]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, headerIds: headerFilter ? [headerFilter] : [] });
    setSlugTouched(false);
    setLogoFile(null);
    setLogoPreview("");
    setBannerFile(null);
    setBannerPreview("");
    setRemoveBanner(false);
    setFormError("");
    setOpen(true);
  };

  const openEdit = (b) => {
    setEditing(b);
    setForm({
      name: b.name || "",
      headerIds: (b.headerIds || []).map(String),
      storeName: b.storeName || "",
      slug: b.slug || "",
      description: b.description || "",
      status: b.status === "inactive" ? "inactive" : "active",
    });
    setSlugTouched(true);
    setLogoFile(null);
    setLogoPreview(b.logo || "");
    setBannerFile(null);
    setBannerPreview(b.banner || "");
    setRemoveBanner(false);
    setFormError("");
    setOpen(true);
  };

  const pickFile = (file, setFile, setPreview) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      setFormError("Please choose a picture (JPG, PNG or WEBP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("The picture is larger than 5 MB. Please choose a smaller one.");
      return;
    }
    setFormError("");
    setFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const setName = (name) => {
    setForm((f) => ({ ...f, name, slug: slugTouched ? f.slug : slugOf(name ? `${name} store` : "") }));
  };

  const toggleHeader = (id) => {
    setForm((f) => ({
      ...f,
      headerIds: f.headerIds.includes(id) ? f.headerIds.filter((x) => x !== id) : [...f.headerIds, id],
    }));
  };

  const save = async () => {
    const name = form.name.trim();
    if (!name) return setFormError("Please enter the brand name.");
    if (form.headerIds.length === 0) return setFormError("Please select at least one header category (for example Mobiles).");
    if (!logoFile && !logoPreview) return setFormError("Please upload the brand logo.");
    const slug = form.slug.trim() || slugOf(`${name} store`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      return setFormError("Brand Store URL can only have small letters, numbers and dashes (example: motorola-store).");
    }
    setFormError("");
    setSaving(true);
    try {
      const data = new FormData();
      data.append("name", name);
      data.append("headerIds", JSON.stringify(form.headerIds));
      data.append("storeName", form.storeName.trim());
      data.append("slug", slug);
      data.append("description", form.description);
      data.append("status", form.status);
      if (logoFile) data.append("logo", logoFile);
      if (bannerFile) data.append("banner", bannerFile);
      else if (editing && removeBanner) data.append("banner", "");
      if (editing) await adminApi.updateBrand(editing._id, data);
      else await adminApi.createBrand(data);
      invalidateCache("/brands");
      invalidateCache("/products");
      toast.success(editing ? "Brand saved." : "Brand created.");
      setOpen(false);
      loadBrands();
    } catch (err) {
      setFormError(messageOf(err, "The brand could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (b) => {
    try {
      const data = new FormData();
      data.append("status", b.status === "active" ? "inactive" : "active");
      await adminApi.updateBrand(b._id, data);
      invalidateCache("/brands");
      toast.success(b.status === "active" ? "Brand switched off. Sellers will not see it." : "Brand switched on.");
      loadBrands();
    } catch (err) {
      toast.error(messageOf(err, "Could not change the brand."));
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await adminApi.deleteBrand(target._id);
      invalidateCache("/brands");
      toast.success("Brand deleted.");
      loadBrands();
    } catch (err) {
      toast.error(messageOf(err, "Could not delete the brand."));
    }
  };

  return (
    <div className="space-y-5" data-testid="brand-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Brands</h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            Make a brand once. Sellers pick it while adding a product, and customers get one Brand Store page with all
            products of that brand.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 cursor-pointer"
          data-testid="brand-add"
        >
          <Plus size={16} /> Add Brand
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search a brand"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={headerFilter}
          onChange={(e) => setHeaderFilter(e.target.value)}
          className={`${inputClass} max-w-[240px]`}
          aria-label="Show brands of a header category"
        >
          <option value="">All header categories</option>
          {headers.map((h) => (
            <option key={h._id} value={h._id}>
              {h.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading brands…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center">
          <Store className="mx-auto text-gray-300" size={36} />
          <p className="mt-3 text-sm font-bold text-gray-700">
            {brands.length === 0 ? "No brand yet." : "No brand matches."}
          </p>
          {brands.length === 0 && (
            <p className="text-xs text-gray-500 mt-1">Click “Add Brand” to make the first one (for example Samsung).</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shown.map((b) => (
            <div
              key={b._id}
              className={`rounded-2xl border bg-white p-4 flex flex-col gap-3 ${b.status === "inactive" ? "border-gray-200 opacity-70" : "border-gray-200"}`}
              data-testid="brand-card"
            >
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 rounded-xl border border-gray-200 bg-white flex items-center justify-center overflow-hidden">
                  {b.logo ? <img src={b.logo} alt={b.name} className="max-h-full max-w-full object-contain" /> : <Store className="text-gray-300" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-gray-900 truncate">{b.name}</p>
                  <p className="text-xs text-gray-500 truncate">{b.storeName || `${b.name} Store`}</p>
                  <p className="text-[11px] text-gray-400 truncate">/brand/{b.slug}</p>
                </div>
                <span
                  className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${b.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}
                >
                  {b.status === "active" ? "On" : "Off"}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(b.headerIds || []).map((id) => (
                  <span key={id} className="text-[11px] font-semibold rounded-full bg-blue-50 text-blue-700 px-2 py-0.5">
                    {headerName(id) || "Category"}
                  </span>
                ))}
              </div>
              <div className="flex items-center justify-between mt-auto">
                <span className="text-xs text-gray-500">
                  {b.productCount} product{b.productCount === 1 ? "" : "s"}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleStatus(b)}
                    title={b.status === "active" ? "Switch off" : "Switch on"}
                    className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 cursor-pointer"
                  >
                    {b.status === "active" ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                  <button type="button" onClick={() => openEdit(b)} title="Edit" className="p-2 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer" data-testid="brand-edit">
                    <Pencil size={16} />
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(b)} title="Delete" className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[2000] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="bg-gray-50 w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between bg-white border-b border-gray-200 px-5 py-4">
              <h2 className="text-lg font-black text-gray-900">{editing ? "Edit Brand" : "Add Brand"}</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-gray-100 cursor-pointer" aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <FormCard title="Where is this brand sold?" hint="Sellers will see this brand only in the header categories you tick here.">
                <div className="flex flex-wrap gap-2" data-testid="brand-headers">
                  {headers.map((h) => {
                    const on = form.headerIds.includes(String(h._id));
                    return (
                      <button
                        key={h._id}
                        type="button"
                        onClick={() => toggleHeader(String(h._id))}
                        aria-pressed={on}
                        className={`rounded-full border-2 px-3.5 py-1.5 text-sm font-bold cursor-pointer ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 bg-white text-gray-600"}`}
                      >
                        {on ? "✓ " : ""}
                        {h.name}
                      </button>
                    );
                  })}
                </div>
              </FormCard>

              <FormCard title="Brand">
                <div>
                  <FieldLabel required>Brand name</FieldLabel>
                  <input value={form.name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Example: Samsung" maxLength={60} data-testid="brand-name" />
                </div>
                <div>
                  <FieldLabel required hint="A square picture on a white background looks best.">
                    Brand logo
                  </FieldLabel>
                  <div className="flex items-center gap-3">
                    <div className="h-16 w-16 rounded-xl border border-gray-200 bg-white flex items-center justify-center overflow-hidden">
                      {logoPreview ? <img src={logoPreview} alt="Logo" className="max-h-full max-w-full object-contain" /> : <Store className="text-gray-300" />}
                    </div>
                    <label className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-sm font-bold text-gray-700 cursor-pointer hover:bg-gray-50">
                      <Upload size={15} /> {logoPreview ? "Change logo" : "Upload logo"}
                      <input type="file" accept="image/*" className="hidden" data-testid="brand-logo" onChange={(e) => pickFile(e.target.files?.[0], setLogoFile, setLogoPreview)} />
                    </label>
                  </div>
                </div>
              </FormCard>

              <FormCard title="Brand Store page" hint="Customers open this page from “Visit the … Store” on a product.">
                <div>
                  <FieldLabel hint={`Shown on the product page. If empty we use "${form.name || "Brand"} Store".`}>Brand Store name</FieldLabel>
                  <input value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} className={inputClass} placeholder={`${form.name || "Samsung"} Store`} maxLength={80} />
                </div>
                <div>
                  <FieldLabel hint="Small letters, numbers and dashes only.">Brand Store URL</FieldLabel>
                  <div className="flex items-center rounded-xl border border-gray-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500">
                    <span className="px-3 text-sm text-gray-400 select-none">/brand/</span>
                    <input
                      value={form.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setForm({ ...form, slug: e.target.value.toLowerCase() });
                      }}
                      className="flex-1 py-2.5 pr-3 text-[15px] outline-none"
                      placeholder="samsung-store"
                      maxLength={60}
                      data-testid="brand-slug"
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel hint="A wide picture (about 1200 x 300). Optional.">Brand banner</FieldLabel>
                  {bannerPreview && !removeBanner && <img src={bannerPreview} alt="Banner" className="mb-2 h-24 w-full object-cover rounded-xl border border-gray-200" />}
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-sm font-bold text-gray-700 cursor-pointer hover:bg-gray-50">
                      <Upload size={15} /> {bannerPreview && !removeBanner ? "Change banner" : "Upload banner"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          setRemoveBanner(false);
                          pickFile(e.target.files?.[0], setBannerFile, setBannerPreview);
                        }}
                      />
                    </label>
                    {bannerPreview && !removeBanner && (
                      <button
                        type="button"
                        onClick={() => {
                          setRemoveBanner(true);
                          setBannerFile(null);
                          setBannerPreview("");
                        }}
                        className="text-sm font-bold text-red-600 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <FieldLabel hint="Two or three lines about the brand. Optional.">Brand description</FieldLabel>
                  <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} maxLength={1000} className={inputClass} />
                </div>
              </FormCard>

              <FormCard title="Show to sellers">
                <SwitchRow
                  checked={form.status === "active"}
                  onChange={(on) => setForm({ ...form, status: on ? "active" : "inactive" })}
                  title="Sellers can pick this brand"
                  description="Switch OFF to hide it from new products. Old products keep their brand."
                />
              </FormCard>

              {formError && (
                <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm font-semibold text-red-700" data-testid="brand-error">
                  {formError}
                </p>
              )}
              <div className="flex gap-3 pb-2">
                <button type="button" onClick={() => setOpen(false)} className="flex-1 rounded-xl border border-gray-300 bg-white py-3 text-sm font-bold text-gray-700 cursor-pointer">
                  Cancel
                </button>
                <button type="button" disabled={saving} onClick={save} className="flex-1 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white disabled:opacity-60 cursor-pointer" data-testid="brand-save">
                  {saving ? "Saving…" : "Save Brand"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[2100] bg-black/50 flex items-center justify-center p-4" role="alertdialog">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-3">
            <h3 className="text-lg font-black text-gray-900">Delete “{deleteTarget.name}”?</h3>
            <p className="text-sm text-gray-600">
              {deleteTarget.productCount > 0
                ? `${deleteTarget.productCount} product(s) use this brand, so it can not be deleted. Switch it off instead.`
                : "This brand and its Brand Store page will be removed."}
            </p>
            <div className="flex gap-3">
              <button type="button" onClick={() => setDeleteTarget(null)} className="flex-1 rounded-xl border border-gray-300 py-2.5 text-sm font-bold cursor-pointer">
                {deleteTarget.productCount > 0 ? "OK" : "Cancel"}
              </button>
              {deleteTarget.productCount === 0 && (
                <button type="button" onClick={confirmDelete} className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white cursor-pointer" data-testid="brand-delete-confirm">
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BrandManagement;

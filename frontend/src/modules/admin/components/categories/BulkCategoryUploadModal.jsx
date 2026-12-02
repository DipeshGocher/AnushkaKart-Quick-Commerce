import React, { useRef, useState } from "react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { invalidateCache } from "@core/api/dedupe";

const STATUS = {
  new: { label: "Will be created", cls: "bg-emerald-100 text-emerald-700" },
  created: { label: "Created", cls: "bg-emerald-100 text-emerald-700" },
  exists: { label: "Already there", cls: "bg-slate-100 text-slate-600" },
  duplicate: { label: "Repeated row", cls: "bg-slate-100 text-slate-600" },
  error: { label: "Skipped", cls: "bg-rose-100 text-rose-700" },
};

async function errorText(error, fallback) {
  const data = error?.response?.data;
  try {
    if (data instanceof Blob) return JSON.parse(await data.text()).message || fallback;
  } catch {
    /* not json */
  }
  return data?.message || error?.message || fallback;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** The customer app and other admin screens keep a copy of the category list: tell them it changed. */
function broadcastCategoryUpdate() {
  invalidateCache("/categories");
  invalidateCache("/admin/categories");
  invalidateCache("/products");
  invalidateCache("/experience");
  try {
    ["v6", "v7", "v8"].forEach((v) => localStorage.removeItem(`anushkakart:home_cache:${v}`));
    localStorage.setItem("anushkakart:cms_version", String(Date.now()));
    window.dispatchEvent(new CustomEvent("anushkakart:cms_updated"));
  } catch {
    /* storage not available */
  }
}

/**
 * Bulk upload of categories: 1) download the Excel template  2) choose the filled file, we check it
 * 3) save. Rows with a mistake are skipped and explained, every other row is saved.
 */
export default function BulkCategoryUploadModal({ isOpen, onClose, onSaved }) {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(""); // "template" | "check" | "save"
  const [plan, setPlan] = useState(null); // { summary, rows, willCreate }
  const [saved, setSaved] = useState(false);
  const [fileError, setFileError] = useState("");

  if (!isOpen) return null;

  const reset = () => {
    setFile(null);
    setPlan(null);
    setSaved(false);
    setFileError("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const close = () => {
    if (busy === "save") return; // do not close while saving
    const didSave = saved;
    reset();
    onClose();
    if (didSave && onSaved) onSaved();
  };

  const getTemplate = async () => {
    setBusy("template");
    try {
      const res = await adminApi.downloadCategoryTemplate();
      downloadBlob(res.data, "category-upload-template.xlsx");
    } catch (e) {
      toast.error(await errorText(e, "Could not download the template."));
    } finally {
      setBusy("");
    }
  };

  const check = async (picked) => {
    setFile(picked);
    setPlan(null);
    setSaved(false);
    setFileError("");
    if (!picked) return;
    setBusy("check");
    try {
      const res = await adminApi.bulkPreviewCategories(picked);
      setPlan(res.data.result);
    } catch (e) {
      setFileError(await errorText(e, "Could not check the file."));
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    if (!file) return;
    setBusy("save");
    try {
      const res = await adminApi.bulkCommitCategories(file);
      setPlan(res.data.result);
      setSaved(true);
      broadcastCategoryUpdate();
      const s = res.data.result.summary;
      toast.success(`${s.created} categor${s.created === 1 ? "y" : "ies"} created.`);
    } catch (e) {
      toast.error(await errorText(e, "Could not save the file."));
    } finally {
      setBusy("");
    }
  };

  const s = plan?.summary;
  const savable = s ? s.newTotal : 0;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-6" data-testid="bulk-category-modal">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={close} />
      <div className="relative z-10 flex max-h-[calc(100vh-2rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h3 className="text-lg font-black text-slate-900">Bulk Upload Categories</h3>
            <p className="text-xs font-medium text-slate-500">Create Header, Main and Sub categories together from an Excel file.</p>
          </div>
          <button type="button" onClick={close} disabled={busy === "save"} className="rounded-full p-2 text-xl leading-none text-slate-500 hover:bg-slate-100 disabled:opacity-40" aria-label="Close">×</button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {!saved && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Step 1</p>
                <h4 className="mt-1 text-sm font-bold text-slate-900">Download the Excel template</h4>
                <p className="mt-1 text-xs text-slate-500">Three columns: Header (must), Main Category and Sub Category (both optional). It has 2 example rows.</p>
                <button type="button" onClick={getTemplate} disabled={busy === "template"} data-testid="bulk-category-template" className="mt-3 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-slate-800 disabled:opacity-60">
                  {busy === "template" ? "Preparing..." : "Download template"}
                </button>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Step 2</p>
                <h4 className="mt-1 text-sm font-bold text-slate-900">Choose your filled file</h4>
                <p className="mt-1 text-xs text-slate-500">.xlsx file, up to 500 rows. We check it first. Nothing is saved yet.</p>
                <label className="mt-3 inline-flex cursor-pointer items-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-slate-500">
                  {file ? file.name : "Choose Excel file"}
                  <input ref={fileRef} type="file" accept=".xlsx" data-testid="bulk-category-file" className="hidden" onChange={(e) => check(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
          )}

          {busy === "check" && <p className="text-sm font-bold text-slate-600" data-testid="bulk-category-checking">Checking your file...</p>}
          {fileError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700" data-testid="bulk-category-error">{fileError}</div>
          )}

          {s && (
            <div className="flex flex-wrap gap-2" data-testid="bulk-category-summary">
              <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">{s.rows} rows</span>
              {saved ? (
                <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-700">{s.created} created</span>
              ) : (
                <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-700">
                  {s.newHeaders} Header · {s.newMain} Main · {s.newSub} Sub will be created
                </span>
              )}
              {s.existing > 0 && <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">{s.existing} already there</span>}
              {s.errors > 0 && <span className="rounded-full bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-700">{s.errors} skipped (mistake)</span>}
            </div>
          )}

          {plan && (
            <div className="overflow-x-auto rounded-2xl border border-slate-100">
              <table className="w-full min-w-[560px] text-left text-sm" data-testid="bulk-category-table">
                <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Excel row</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {plan.rows.map((r) => {
                    const st = STATUS[r.status] || STATUS.error;
                    return (
                      <tr key={r.row} data-status={r.status} className="align-top">
                        <td className="px-3 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">{r.row}</td>
                        <td className="px-3 py-3 font-bold text-slate-900">{r.path || "-"}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                          {r.message && <p className={`mt-1 text-[11px] font-medium ${r.status === "error" ? "text-rose-600" : "text-slate-500"}`}>{r.message}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {plan && saved && (
            <p className="rounded-2xl bg-amber-50 p-3 text-xs font-semibold text-amber-800">
              Next: open each new category with Edit to add its image / icon, and set the commission and fees (they start at 0).
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-6">
          {saved ? (
            <>
              <button type="button" onClick={reset} className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100">Upload another file</button>
              <button type="button" onClick={close} data-testid="bulk-category-done" className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white">Done</button>
            </>
          ) : (
            <>
              <button type="button" onClick={close} disabled={busy === "save"} className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100">Cancel</button>
              <button
                type="button"
                onClick={save}
                disabled={!plan || savable === 0 || busy === "save"}
                data-testid="bulk-category-save"
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy === "save" ? "Saving..." : savable ? `Save ${savable} categor${savable > 1 ? "ies" : "y"}` : "Save"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

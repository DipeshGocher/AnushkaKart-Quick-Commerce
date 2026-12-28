import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Store, ShoppingBag, Globe, Plus, Pencil, Trash2, Loader2, Copy, Check, X, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { adminPlatformLinksApi } from "../services/api/platformLinksApi";

const inputClass =
  "w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all disabled:opacity-60";

const errorText = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

// The three panels of this project. The address is made from the site you are on, so it is always right.
const siteAddress = () => (typeof window === "undefined" ? "" : window.location.origin);
const PANELS = [
  { id: "admin", label: "Admin Panel", note: "Login page of the admin panel", path: "/admin/auth", icon: ShieldCheck, tone: "bg-indigo-50 text-indigo-600" },
  { id: "seller", label: "Seller Panel", note: "Login page for sellers", path: "/seller/auth", icon: Store, tone: "bg-emerald-50 text-emerald-600" },
  { id: "customer", label: "Customer App", note: "The shop your customers see (website)", path: "/", icon: ShoppingBag, tone: "bg-amber-50 text-amber-600" },
];

const CopyButton = ({ text }) => {
  const [done, setDone] = useState(false);
  const copy = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error("Could not copy. Select the address and copy it.");
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copy link"
      className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
    >
      {done ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
    </button>
  );
};

/** One row: click anywhere on it and the link opens in a new browser tab. */
const LinkRow = ({ icon: Icon, tone, label, note, url, testId, actions }) => (
  <div className="flex items-center gap-2 rounded-2xl border border-gray-100 bg-white p-2 shadow-sm hover:border-primary/30 hover:shadow-md transition-all" data-testid={testId}>
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2"
      data-testid={`${testId}-open`}
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon size={22} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-bold text-gray-900">{label}</span>
        {note && <span className="block break-words text-xs text-gray-500">{note}</span>}
        <span className="block break-all text-xs font-medium text-primary" data-testid={`${testId}-url`}>{url}</span>
      </span>
      <ExternalLink size={16} className="shrink-0 text-gray-300" />
    </a>
    <CopyButton text={url} />
    {actions}
  </div>
);

const LinkModal = ({ link, onClose, onSaved }) => {
  const editing = Boolean(link);
  const [form, setForm] = useState({ label: link?.label || "", url: link?.url || "" });
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.label.trim()) return toast.error("Enter a name for the link.");
    if (!form.url.trim()) return toast.error("Enter the link address.");
    setSaving(true);
    try {
      if (editing) await adminPlatformLinksApi.updatePlatformLink(link._id, form);
      else await adminPlatformLinksApi.createPlatformLink(form);
      toast.success(editing ? "Link saved" : "Link added");
      onSaved();
    } catch (error) {
      toast.error(errorText(error, "Could not save the link."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={submit} className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl" data-testid="link-modal">
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-bold text-gray-900">{editing ? "Edit Link" : "Add Link"}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Name</label>
            <input
              className={inputClass}
              value={form.label}
              maxLength={60}
              placeholder="e.g. Google Drive, Play Store page"
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              data-testid="link-name"
              autoFocus
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Link address</label>
            <input
              className={inputClass}
              value={form.url}
              placeholder="e.g. https://example.com"
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              data-testid="link-url"
              inputMode="url"
              autoCapitalize="none"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-100 p-4">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
            data-testid="link-save"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {editing ? "Save" : "Add Link"}
          </button>
        </div>
      </form>
    </div>
  );
};

const PlatformLinks = () => {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | "new" | link
  const [removingId, setRemovingId] = useState("");
  const base = siteAddress();

  const load = useCallback(async () => {
    try {
      const res = await adminPlatformLinksApi.listPlatformLinks();
      const body = res?.data || res;
      setLinks(Array.isArray(body?.results) ? body.results : Array.isArray(body?.result) ? body.result : []);
    } catch (error) {
      toast.error(errorText(error, "Could not load the saved links."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (link) => {
    if (!window.confirm(`Remove "${link.label}"?`)) return;
    setRemovingId(link._id);
    try {
      await adminPlatformLinksApi.deletePlatformLink(link._id);
      toast.success("Link removed");
      await load();
    } catch (error) {
      toast.error(errorText(error, "Could not remove the link."));
    } finally {
      setRemovingId("");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6" data-testid="platform-links-page">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Platforms Links</h1>
        <p className="mt-1 text-sm text-gray-500">Tap a link to open it in your browser.</p>
      </div>

      <section className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wide text-gray-400">Our panels</h2>
        {PANELS.map((p) => (
          <LinkRow key={p.id} icon={p.icon} tone={p.tone} label={p.label} note={p.note} url={`${base}${p.path}`} testId={`panel-${p.id}`} />
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wide text-gray-400">My links</h2>
        {loading ? (
          <div className="flex justify-center py-6 text-gray-400">
            <Loader2 className="animate-spin" />
          </div>
        ) : links.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-500" data-testid="no-custom-links">
            No links added yet. Use the button below to add your own links.
          </p>
        ) : (
          links.map((l) => (
            <LinkRow
              key={l._id}
              icon={Globe}
              tone="bg-sky-50 text-sky-600"
              label={l.label}
              url={l.url}
              testId={`custom-${l._id}`}
              actions={
                <>
                  <button type="button" onClick={() => setModal(l)} aria-label={`Edit ${l.label}`} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(l)}
                    disabled={removingId === l._id}
                    aria-label={`Remove ${l.label}`}
                    className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    {removingId === l._id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  </button>
                </>
              }
            />
          ))
        )}

        <button
          type="button"
          onClick={() => setModal("new")}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-white py-3 text-sm font-bold text-primary hover:bg-primary/5"
          data-testid="add-link"
        >
          <Plus size={18} /> Add Link
        </button>
      </section>

      {modal && (
        <LinkModal
          link={modal === "new" ? null : modal}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            load();
          }}
        />
      )}
    </div>
  );
};

export default PlatformLinks;

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, Plus, Trash2, ArrowUp, ArrowDown, Eye, EyeOff, X, Loader2, Save, UploadCloud, AlertTriangle, CheckCircle2, Search } from "lucide-react";
import { toast } from "sonner";
import Card from "@shared/components/ui/Card";
import { cn } from "@/lib/utils";
import { clearAllCache, invalidateCache } from "@core/api/dedupe";
import { adminApi } from "../services/adminApi";
import { adminUsersApi } from "../services/api/usersApi";

// Built-in pictures of the Home page category sections (shown when the admin has not set one)
import freshGroceryAllBanner from "@/assets/banners/fresh_grocery_all_banner.jpg";
import electronicsAllBanner from "@/assets/banners/electronics_all_banner.jpg";
import mobilesAllBanner from "@/assets/banners/mobiles_all_banner.jpg";
import beautyAllBanner from "@/assets/banners/beauty_all_banner.jpg";
import fashionAllBanner from "@/assets/banners/fashion_all_banner.jpg";
import homeAllBanner from "@/assets/banners/home_all_banner.jpg";

/**
 * Banner Manager: every banner of the customer web + apps in ONE place, page by page.
 *   Home page      -> Top slider, Category sections (one banner per category), Below New Arrivals
 *   Category page  -> Top slider, Below Top Deals   (one page per category)
 *   Order page     -> Order details banner
 *   Seller store   -> up to 3 banners on a seller's store page
 * Each banner: small picture (best size 1920 x 800 px = 2.4:1), where it opens, Show / Hide, and its place in the order (up / down).
 * The data stays where it always was (HeroConfig for sliders, Settings for strips + order banner), so the
 * customer side keeps working as before.
 */

const MAX_SLIDER = 10;
// Best size 1920 x 800 px (2.4:1). Other shapes (for example 16:9) are accepted too: the customer apps show the whole
// picture in its own shape and the page below simply moves down or up. Only absurd shapes are refused.
const RATIO = 2.4;
const RATIO_TOLERANCE = 0.2;
const MIN_RATIO = 1.2;
const MAX_RATIO = 4;
const isBestShape = (w, h) => w > 0 && h > 0 && Math.abs(w / h - RATIO) <= RATIO_TOLERANCE;
const isUsableShape = (w, h) => w > 0 && h > 0 && w / h >= MIN_RATIO && w / h <= MAX_RATIO;

// same name rules as the customer web + apps use for the built-in section pictures
const defaultSectionImage = (name = "", slug = "") => {
  const text = `${name} ${slug}`.toLowerCase();
  if (/grocer/.test(text)) return freshGroceryAllBanner;
  if (/electr/.test(text)) return electronicsAllBanner;
  if (/mobil|phone|smartphon/.test(text)) return mobilesAllBanner;
  if (/beaut|cosmetic|skin/.test(text)) return beautyAllBanner;
  if (/fashion|cloth|apparel/.test(text)) return fashionAllBanner;
  if (/home|appliance|kitchen/.test(text)) return homeAllBanner;
  return "";
};

// width / height of a picture file, and whether it is a usable banner shape
const measureFile = (file) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth, h: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve({ w: 0, h: 0 }); };
    img.src = url;
  });

const SPOT_HINTS = {
  "home:top": "The sliding banners at the very top of the Home page.",
  "home:sections": "One banner above each category's products on the Home page (Groceries, Electronics…). Without your picture, the built-in picture is shown. Website only: the new app Home page does not show these.",
  "home:strip": "The single banner on the Home page after New Arrivals. Without your picture, the built-in Quick Commerce banner is shown.",
  "cat:top": "The sliding banners at the top of this category's page.",
  "cat:strip": "The single banner on this category's page: on the website between Top Deals and the product list, in the app below New Arrivals.",
  "order:main": "The banner shown on a customer's order details page.",
  "seller:store": "Up to 3 banners at the top of this seller's store page.",
};

const uid = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const norm = (v) => String(v ?? "").trim().toLowerCase();

const FIXED_PAGES = [
  { kind: "route", label: "Home page", path: "/" },
  { kind: "route", label: "Offers page", path: "/offers" },
  { kind: "route", label: "My orders", path: "/orders" },
  { kind: "route", label: "Wishlist", path: "/wishlist" },
  { kind: "route", label: "Cart", path: "/cart" },
];

// ---- link <-> text --------------------------------------------------------
// The picker keeps one string: "" (no link), a path ("/offers", "/product/<id>"), a full https link, or "header:<id>"
// (a category tab: the customer apps open that tab). Saving turns it into what each place stores.
function linkKind(link) {
  if (!link) return "none";
  if (link.startsWith("header:")) return "category";
  if (FIXED_PAGES.some((p) => p.path === link)) return `route:${link}`;
  if (link.startsWith("/product/")) return "product";
  if (link === "__legacy") return "legacy";
  return "custom";
}

function LinkPicker({ item, headers, onChange, allowExternal = true, disabled = false }) {
  const link = item.link || "";
  const kind = item.legacy && !item.legacyCleared ? "legacy" : linkKind(link);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const debounce = useRef(null);

  const search = (q) => {
    setQuery(q);
    clearTimeout(debounce.current);
    if (q.trim().length < 2) return setResults([]);
    debounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await adminApi.getProducts({ search: q.trim(), limit: 8 });
        const raw = res.data?.results || res.data?.result?.items || res.data?.result || [];
        setResults(Array.isArray(raw) ? raw.slice(0, 8) : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
  };

  const onKind = (v) => {
    if (v === "none") onChange({ link: "", legacyCleared: true });
    else if (v.startsWith("route:")) onChange({ link: v.slice(6), legacyCleared: true });
    else if (v === "category") onChange({ link: headers[0] ? `header:${headers[0]._id}` : "", legacyCleared: true });
    else if (v === "product") onChange({ link: "", productPick: true, legacyCleared: true });
    else if (v === "custom") onChange({ link: "https://", legacyCleared: true });
    // "legacy" = keep the old link: nothing to change
  };

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <select
        value={item.productPick && !link ? "product" : kind}
        onChange={(e) => onKind(e.target.value)}
        disabled={disabled}
        className="w-full max-w-[260px] px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none cursor-pointer disabled:opacity-60 disabled:cursor-default"
        aria-label="When tapped, open"
      >
        {item.legacy && !item.legacyCleared && <option value="legacy">Old link (keep)</option>}
        <option value="none">No link</option>
        {FIXED_PAGES.map((p) => (
          <option key={p.path} value={`route:${p.path}`}>{p.label}</option>
        ))}
        <option value="category">A category page…</option>
        <option value="product">A product…</option>
        {allowExternal && <option value="custom">Other link…</option>}
      </select>

      {kind === "category" && (
        <select
          value={link.slice(7)}
          onChange={(e) => onChange({ link: `header:${e.target.value}` })}
          className="w-full max-w-[260px] px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none cursor-pointer"
        >
          {headers.map((h) => (
            <option key={h._id} value={h._id}>{h.name}</option>
          ))}
        </select>
      )}

      {(kind === "product" || (item.productPick && !link)) && (
        <div className="relative w-full max-w-[260px]">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder={link.startsWith("/product/") ? (item.linkLabel || "Change product…") : "Search product name"}
              className="w-full text-xs outline-none bg-transparent"
            />
            {searching && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
          </div>
          {results.length > 0 && (
            <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-auto">
              {results.map((p) => (
                <button
                  key={p._id}
                  type="button"
                  onClick={() => {
                    onChange({ link: `/product/${p._id}`, linkLabel: p.name, productPick: false });
                    setResults([]);
                    setQuery("");
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-slate-50 truncate cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {kind === "custom" && (
        <input
          value={link}
          onChange={(e) => onChange({ link: e.target.value })}
          placeholder="/offers or https://…"
          className="w-full max-w-[260px] px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none"
        />
      )}

      {kind === "legacy" && (
        <span className="text-[11px] text-slate-400 truncate max-w-[260px]">{item.legacy.linkType}: {item.legacy.linkValue}</span>
      )}
    </div>
  );
}

// ---- one banner row (small) -----------------------------------------------
function BannerRow({ item, index, total, headers, onChange, onMove, onRemove, noStatus = false, allowExternal = true }) {
  const [wrongRatio, setWrongRatio] = useState(false);
  return (
    <div className={cn("flex items-center gap-3 p-2 rounded-xl border bg-white", item.status === "inactive" ? "border-slate-200 opacity-60" : "border-slate-200")}>
      <div className="flex flex-col items-center gap-0.5 shrink-0">
        <button type="button" disabled={index === 0} onClick={() => onMove(index, -1)} className="p-1 rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-default" aria-label="Move up (show earlier)">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <span className="text-[10px] font-black text-slate-400 leading-none">{index + 1}</span>
        <button type="button" disabled={index === total - 1} onClick={() => onMove(index, 1)} className="p-1 rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-default" aria-label="Move down (show later)">
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="relative shrink-0 w-[112px] rounded-lg overflow-hidden bg-slate-100 border border-slate-200" style={{ aspectRatio: "2.4 / 1" }}>
        <img
          src={item.image}
          alt={`Banner ${index + 1}`}
          className="w-full h-full object-contain"
          onLoad={(e) => setWrongRatio(!isBestShape(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))}
        />
        {wrongRatio && (
          <span title="This picture is not 1920 × 800 (2.4:1). Customers still see all of it, but it is taller or shorter than the others and the page below moves. Best size: 1920 × 800 px." className="absolute bottom-0.5 left-0.5 flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500 text-white text-[9px] font-bold">
            <AlertTriangle className="h-2.5 w-2.5" /> Other size
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <LinkPicker item={item} headers={headers} allowExternal={allowExternal} onChange={(patch) => onChange(index, patch)} />
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!noStatus && <button
          type="button"
          onClick={() => onChange(index, { status: item.status === "inactive" ? "active" : "inactive" })}
          className={cn("flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer", item.status === "inactive" ? "bg-slate-100 text-slate-500" : "bg-emerald-50 text-emerald-700")}
          title={item.status === "inactive" ? "Hidden from customers. Click to show." : "Shown to customers. Click to hide."}
        >
          {item.status === "inactive" ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {item.status === "inactive" ? "Hidden" : "Shown"}
        </button>}
        <button type="button" onClick={() => onRemove(index)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer" aria-label="Delete banner">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

const MAX_SECTION_PICTURES = 6;

// ---- one category section of the Home page (one or more pictures each) ---------------
function SectionRow({ row, headers, onChange }) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const [wrongRatio, setWrongRatio] = useState(false);

  const extras = row.extras || [];
  const uploadFile = async (file) => {
    if (!file || !/^image\//.test(file.type)) return null;
    const { w, h } = await measureFile(file);
    if (!isUsableShape(w, h)) {
      toast.error(w ? `${w} × ${h} is too tall or too thin for a banner. Please use about 1920 × 800 px.` : "Could not read this picture.");
      return null;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await adminApi.uploadExperienceBanner(fd);
      const url = res.data?.result?.url || res.data?.url;
      if (!url) throw new Error("no url");
      return url;
    } catch {
      toast.error("The picture could not be uploaded. Please try again.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const pick = async (file) => {
    const url = await uploadFile(file);
    if (url) onChange({ image: url, isDefault: false, link: row.link || `header:${row.headerId}` });
  };
  const addExtra = async (file) => {
    if (extras.length + 1 >= MAX_SECTION_PICTURES) return;
    const url = await uploadFile(file);
    if (url) onChange({ extras: [...extras, { uid: uid(), image: url, link: `header:${row.headerId}`, status: "active" }] });
  };
  const patchExtra = (i, p) => onChange({ extras: extras.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const removeExtra = (i) => {
    if (!window.confirm("Delete this picture? It disappears for customers after you press Save.")) return;
    onChange({ extras: extras.filter((_, j) => j !== i) });
  };
  const extraInputRef = useRef(null);

  const shown = row.status !== "inactive";
  return (
    <div className="space-y-1.5">
    <div className={cn("flex flex-wrap items-center gap-3 p-2 rounded-xl border bg-white border-slate-200", !shown && "opacity-60")}>
      <div className="w-[120px] shrink-0">
        <p className="text-xs font-black text-slate-800 truncate">{row.name}</p>
        <p className={cn("text-[10px] font-bold", row.isDefault ? "text-slate-400" : "text-emerald-600")}>{row.isDefault ? (row.image ? "Built-in picture" : "No picture yet") : "Your picture"}</p>
      </div>

      <div className="relative shrink-0 w-[112px] rounded-lg overflow-hidden bg-slate-100 border border-slate-200" style={{ aspectRatio: "2.4 / 1" }}>
        {row.image ? (
          <img src={row.image} alt={`${row.name} section banner`} className="w-full h-full object-contain" onLoad={(e) => setWrongRatio(!isBestShape(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300"><ImageIcon className="h-5 w-5" /></div>
        )}
        {busy && <div className="absolute inset-0 bg-white/70 flex items-center justify-center"><Loader2 className="h-4 w-4 animate-spin text-indigo-600" /></div>}
        {wrongRatio && !row.isDefault && (
          <span title="Not 1920 × 800 (2.4:1). Customers still see all of it, but it is taller or shorter and the page below moves." className="absolute bottom-0.5 left-0.5 flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500 text-white text-[9px] font-bold">
            <AlertTriangle className="h-2.5 w-2.5" /> Other size
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1 shrink-0">
        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold cursor-pointer disabled:opacity-60 flex items-center gap-1">
          <UploadCloud className="h-3.5 w-3.5" /> {row.isDefault ? "Set picture" : "Change picture"}
        </button>
        {!row.isDefault && (
          <button type="button" onClick={() => onChange({ image: row.defaultImage, isDefault: true, link: `header:${row.headerId}`, extras: [] })} className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer text-left">
            Use built-in picture
          </button>
        )}
      </div>

      <div className="flex-1 min-w-[180px]">
        {row.isDefault ? (
          <p className="text-[11px] text-slate-400">Opens the {row.name} tab. Set your own picture to choose another page.</p>
        ) : (
          <LinkPicker item={row} headers={headers} onChange={(patch) => onChange(patch)} />
        )}
      </div>

      <button
        type="button"
        onClick={() => onChange({ status: shown ? "inactive" : "active" })}
        className={cn("flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer shrink-0", shown ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}
        title={shown ? "Shown to customers. Click to hide." : "Hidden from customers. Click to show."}
      >
        {shown ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
        {shown ? "Shown" : "Hidden"}
      </button>
    </div>

    {extras.map((x, i) => {
      const xShown = x.status !== "inactive";
      return (
        <div key={x.uid} className={cn("flex flex-wrap items-center gap-3 p-2 ml-6 rounded-xl border bg-white border-slate-200", !xShown && "opacity-60")}>
          <div className="w-[96px] shrink-0 text-[10px] font-bold text-slate-500">{row.name}<br />picture {i + 2}</div>
          <div className="shrink-0 w-[112px] rounded-lg overflow-hidden bg-slate-100 border border-slate-200" style={{ aspectRatio: "2.4 / 1" }}>
            <img src={x.image} alt={`${row.name} picture ${i + 2}`} className="w-full h-full object-contain" />
          </div>
          <div className="flex-1 min-w-[180px]"><LinkPicker item={x} headers={headers} onChange={(p) => patchExtra(i, p)} /></div>
          <button type="button" onClick={() => patchExtra(i, { status: xShown ? "inactive" : "active" })} className={cn("flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer shrink-0", xShown ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
            {xShown ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {xShown ? "Shown" : "Hidden"}
          </button>
          <button type="button" onClick={() => removeExtra(i)} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer shrink-0" title="Delete this picture"><Trash2 className="h-4 w-4" /></button>
        </div>
      );
    })}

    {!row.isDefault && extras.length + 1 < MAX_SECTION_PICTURES && (
      <div className="ml-6">
        <input ref={extraInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { addExtra(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => extraInputRef.current?.click()} className="px-3 py-1.5 rounded-lg border border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-[11px] font-bold cursor-pointer disabled:opacity-60 flex items-center gap-1">
          <Plus className="h-3.5 w-3.5" /> Add another picture to {row.name} (customers scroll sideways)
        </button>
      </div>
    )}
    </div>
  );
}

// ---- add banners form (several pictures at once) ---------------------------
function AddBannersModal({ slots, onClose, onAdded }) {
  const [files, setFiles] = useState([]); // { id, file, preview, w, h, ok }
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const readSize = (file) =>
    new Promise((resolve) => {
      const preview = URL.createObjectURL(file);
      const img = new window.Image();
      img.onload = () => resolve({ id: uid(), file, preview, w: img.naturalWidth, h: img.naturalHeight, ok: isUsableShape(img.naturalWidth, img.naturalHeight), best: isBestShape(img.naturalWidth, img.naturalHeight) });
      img.onerror = () => resolve({ id: uid(), file, preview, w: 0, h: 0, ok: false, broken: true });
      img.src = preview;
    });

  const pick = async (list) => {
    const chosen = Array.from(list || []).filter((f) => /^image\//.test(f.type));
    if (!chosen.length) return;
    const read = await Promise.all(chosen.map(readSize));
    setFiles((prev) => [...prev, ...read]);
  };

  const good = files.filter((f) => f.ok);
  const toUpload = good.slice(0, slots);

  const upload = async () => {
    if (!toUpload.length) return;
    setBusy(true);
    const done = [];
    const failedFiles = [];
    for (const f of toUpload) {
      try {
        const fd = new FormData();
        fd.append("image", f.file);
        const res = await adminApi.uploadExperienceBanner(fd);
        const url = res.data?.result?.url || res.data?.url;
        if (url) done.push(url);
        else failedFiles.push(f);
      } catch {
        failedFiles.push(f);
      }
    }
    setBusy(false);
    if (done.length) onAdded(done);
    if (failedFiles.length) {
      toast.error(`${failedFiles.length} picture${failedFiles.length > 1 ? "s" : ""} could not be uploaded. Please try again.`);
      // keep only the ones that failed (and the ones not tried yet), so one press of the button retries them
      setFiles((prev) => prev.filter((x) => !toUpload.includes(x) || failedFiles.includes(x)));
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-black text-slate-900">Upload banners</h3>
            <p className="text-xs text-slate-500">Choose one or more pictures. Best size 1920 × 800 px (2.4:1). Other sizes also work, but they show taller or shorter. {slots} more can be added here.</p>
          </div>
          <button type="button" disabled={busy} onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-5 overflow-auto space-y-3">
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-indigo-600" />
            <div>
              <p className="font-bold">For the best view use 1920 × 800 px (2.4:1)</p>
              <p className="text-indigo-700 mt-0.5">A bigger picture such as 16:9 is also fine. It is shown fully and the sections below move down a little, nothing is cut.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}
            className="w-full flex flex-col items-center justify-center gap-1 py-6 border-2 border-dashed border-slate-300 rounded-xl text-slate-500 hover:border-indigo-400 hover:bg-indigo-50/30 cursor-pointer"
          >
            <UploadCloud className="h-6 w-6" />
            <span className="text-sm font-bold">Click to choose pictures</span>
            <span className="text-[11px]">or drag them here (you can pick many)</span>
          </button>
          <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />

          {files.length > 0 && (
            <div className="space-y-1.5">
              {files.map((f) => (
                <div key={f.id} className="flex items-center gap-2.5 p-1.5 rounded-lg border border-slate-200">
                  <div className="w-[72px] shrink-0 rounded overflow-hidden bg-slate-100" style={{ aspectRatio: "2.4 / 1" }}>
                    <img src={f.preview} alt="" className="w-full h-full object-contain" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">{f.file.name}</p>
                    {f.broken ? (
                      <p className="text-[11px] text-rose-600">Could not read this picture</p>
                    ) : f.best ? (
                      <p className="text-[11px] text-emerald-600 flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> {f.w} × {f.h} · 2.4:1 ✓</p>
                    ) : f.ok ? (
                      <p className="text-[11px] text-amber-600">{f.w} × {f.h} will work, but it shows taller or shorter than 1920 × 800 and the page below moves.</p>
                    ) : (
                      <p className="text-[11px] text-rose-600">{f.w} × {f.h} is too tall or too thin for a banner. Please use about 1920 × 800 px.</p>
                    )}
                  </div>
                  <button type="button" disabled={busy} onClick={() => { URL.revokeObjectURL(f.preview); setFiles((prev) => prev.filter((x) => x.id !== f.id)); }} className="p-1 rounded hover:bg-slate-100 cursor-pointer" aria-label="Remove"><X className="h-3.5 w-3.5 text-slate-500" /></button>
                </div>
              ))}
              {good.length > slots && <p className="text-[11px] text-amber-600">Only {slots} more banner{slots === 1 ? "" : "s"} fit here. The first {slots} will be uploaded.</p>}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100">
          <button type="button" disabled={busy} onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Cancel</button>
          <button type="button" disabled={busy || toUpload.length === 0} onClick={upload} className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer disabled:cursor-default">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {busy ? "Uploading…" : `Add ${toUpload.length || ""} banner${toUpload.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- page ------------------------------------------------------------------
export default function BannerManager() {
  const [headers, setHeaders] = useState([]);
  const [settings, setSettings] = useState(null);
  const [pageId, setPageId] = useState("home");
  const [spotId, setSpotId] = useState("top");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingSpot, setLoadingSpot] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [turnOnStrips, setTurnOnStrips] = useState(false);
  const [secRows, setSecRows] = useState([]); // Home page category sections
  const [sellers, setSellers] = useState(null); // null = not allowed / not loaded
  const [sellerId, setSellerId] = useState("");
  const loadSeq = useRef(0);

  const header = useMemo(() => (pageId.startsWith("cat:") ? headers.find((h) => String(h._id) === pageId.slice(4)) : null), [pageId, headers]);

  const pages = useMemo(
    () => [
      { id: "home", label: "Home page" },
      ...headers.map((h) => ({ id: `cat:${h._id}`, label: `${h.name} (category page)` })),
      { id: "order", label: "Order details page" },
      ...(sellers ? [{ id: "seller", label: "Seller store pages" }] : []),
    ],
    [headers, sellers],
  );

  const spots = useMemo(() => {
    if (pageId === "order") return [{ id: "main", label: "Banner on order page", max: MAX_SLIDER, store: "order" }];
    if (pageId === "seller") return [{ id: "store", label: "Store banners", max: 3, store: "seller" }];
    if (pageId === "home") {
      return [
        { id: "top", label: "Top slider", max: MAX_SLIDER, store: "hero" },
        { id: "sections", label: "Category sections", max: 0, store: "sections" },
        { id: "strip", label: "Below New Arrivals", max: 1, store: "strip" },
      ];
    }
    return [
      { id: "top", label: "Top slider", max: MAX_SLIDER, store: "hero" },
      { id: "strip", label: "Below Top Deals", max: 1, store: "strip" },
    ];
  }, [pageId]);
  const spot = spots.find((s) => s.id === spotId) || spots[0];

  // which strip entries belong to this page
  const stripTargetMatches = useCallback(
    (b) => {
      const t = norm(b.headerCategoryId);
      if (pageId === "home") return !t || t === "all";
      if (!header) return false;
      return t === norm(header._id) || t === norm(header.slug) || t === norm(header.name);
    },
    [pageId, header],
  );

  const legacyLinkText = (b) => (b.linkType && b.linkType !== "none" && b.linkValue ? { linkType: b.linkType, linkValue: b.linkValue } : null);

  const slugOf = (id) => headers.find((h) => String(h._id) === String(id))?.slug || "";

  // --- load categories + settings once
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [treeRes, setRes] = await Promise.all([adminApi.getCategoryTree(), adminApi.getSettings()]);
        if (!alive) return;
        // seller list is only for people who may manage seller stores; if it is refused the option just stays hidden
        adminUsersApi.getSellers().then((res) => {
          if (!alive) return;
          const raw = res.data?.results || res.data?.result || res.data?.data || (Array.isArray(res.data) ? res.data : []);
          const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
          setSellers(list);
          if (list[0]) setSellerId((prev) => prev || list[0]._id);
        }).catch(() => {});
        const tree = treeRes.data?.results || treeRes.data?.result || [];
        setHeaders((Array.isArray(tree) ? tree : []).filter((h) => norm(h.name) !== "all" && norm(h.slug) !== "all"));
        setSettings(setRes.data?.result || setRes.data || {});
      } catch {
        toast.error("Could not load. Please refresh the page.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  // --- load the banners of the chosen place
  const loadSpot = useCallback(async () => {
    if (!settings) return;
    const seq = ++loadSeq.current;
    setLoadingSpot(true);
    setDirty(false);
    try {
      if (spot.store === "hero") {
        const params = pageId === "home" ? { pageType: "home" } : { pageType: "header", headerId: pageId.slice(4) };
        const res = await adminApi.getHeroConfig(params);
        if (seq !== loadSeq.current) return;
        const cfg = res.data?.result || res.data || {};
        setItems(
          (cfg.banners?.items || []).filter((b) => b?.imageUrl).map((b) => {
            let legacy = !b.buttonLink ? legacyLinkText(b) : null;
            let link = b.buttonLink || "";
            // An older banner that opens a category tab or a product is shown as a normal choice, not as an "old link".
            if (legacy?.linkType === "header") { link = `header:${legacy.linkValue}`; legacy = null; }
            else if (legacy?.linkType === "product" && /^[a-f0-9]{24}$/i.test(String(legacy.linkValue))) { link = `/product/${legacy.linkValue}`; legacy = null; }
            return { uid: uid(), image: b.imageUrl, link, status: b.status === "inactive" ? "inactive" : "active", legacy, extra: { title: b.title || "", subtitle: b.subtitle || "" } };
          }),
        );
      } else if (spot.store === "sections") {
        const res = await adminApi.getHeroConfig({ pageType: "home" });
        if (seq !== loadSeq.current) return;
        const cfg = res.data?.result || res.data || {};
        const saved = Array.isArray(cfg.categorySectionBanners) ? cfg.categorySectionBanners : [];
        setSecRows(
          headers.map((h) => {
            const entry = saved.find((c) => String(c.headerId) === String(h._id));
            const ownList = (entry?.banners || []).filter((x) => x && x.imageUrl && x.imageUrl !== "default");
            const b = entry?.banners?.[0]?.imageUrl === "default" ? entry.banners[0] : ownList[0] || entry?.banners?.[0];
            const toLink = (x) => (x.buttonLink ? x.buttonLink : x.linkType === "header" && x.linkValue ? `header:${x.linkValue}` : x.linkType === "none" ? "" : `header:${h._id}`);
            const defaultImage = defaultSectionImage(h.name, h.slug);
            const custom = b && b.imageUrl && b.imageUrl !== "default";
            let link = `header:${h._id}`;
            if (custom) {
              if (b.buttonLink) link = b.buttonLink;
              else if (b.linkType === "header" && b.linkValue) link = `header:${b.linkValue}`;
              else if (b.linkType === "none") link = "";
            }
            return {
              uid: uid(), headerId: String(h._id), name: h.name,
              image: custom ? b.imageUrl : defaultImage, defaultImage, isDefault: !custom,
              link, status: b?.status === "inactive" ? "inactive" : "active",
              extras: custom ? ownList.slice(1, MAX_SECTION_PICTURES).map((x) => ({ uid: uid(), image: x.imageUrl, link: toLink(x), status: x.status === "inactive" ? "inactive" : "active" })) : [],
            };
          }),
        );
      } else if (spot.store === "seller") {
        if (!sellerId) { setItems([]); } else {
          const res = await adminUsersApi.getSellerStoreBanners(sellerId);
          if (seq !== loadSeq.current) return;
          const data = res.data?.result || res.data?.results || res.data?.data || res.data || {};
          setItems((Array.isArray(data.storeBanners) ? data.storeBanners : []).filter((b) => b?.imageUrl).map((b) => ({ uid: uid(), image: b.imageUrl, link: b.linkUrl || "", status: "active", extra: { title: b.title || "" } })));
        }
      } else if (spot.store === "strip") {
        const all = settings.categoriesBanner?.banners || [];
        setItems(
          all.filter((b) => b?.image && stripTargetMatches(b)).map((b) => ({ uid: uid(), image: b.image, link: b.buttonLink || b.link || "", status: b.status === "inactive" ? "inactive" : "active", extra: b })),
        );
      } else {
        const all = settings.orderStatusBanner?.banners || [];
        setItems(all.filter((b) => b?.image).map((b) => ({ uid: uid(), image: b.image, link: b.link || "", status: b.status === "inactive" ? "inactive" : "active", extra: b })));
      }
    } catch {
      if (seq === loadSeq.current) {
        setItems([]);
        toast.error("Could not load the banners of this page.");
      }
    } finally {
      if (seq === loadSeq.current) setLoadingSpot(false);
    }
  }, [settings, spot.store, pageId, stripTargetMatches, headers, sellerId]);

  useEffect(() => {
    loadSpot();
  }, [loadSpot]);

  // warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const confirmLeave = () => !dirty || window.confirm("You have unsaved changes on this page. Leave without saving?");
  const changePage = (id) => {
    if (id === pageId || !confirmLeave()) return;
    setPageId(id);
    setSpotId(id === "order" ? "main" : id === "seller" ? "store" : "top");
  };
  const changeSeller = (id) => {
    if (id === sellerId || !confirmLeave()) return;
    setSellerId(id);
  };
  const patchSection = (index, patch) => {
    setSecRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setDirty(true);
  };
  const changeSpot = (id) => {
    if (id === spotId || !confirmLeave()) return;
    setSpotId(id);
  };

  const patchItem = (index, patch) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    setDirty(true);
  };
  const moveItem = (index, dir) => {
    setItems((prev) => {
      const j = index + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = prev.slice();
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
    setDirty(true);
  };
  const removeItem = (index) => {
    if (!window.confirm("Delete this banner? It disappears for customers after you press Save.")) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };
  const addUrls = (urls) => {
    setItems((prev) => [...prev, ...urls.map((url) => ({ uid: uid(), image: url, link: "", status: "active", extra: {} }))].slice(0, Math.max(spot.max, prev.length)));
    setDirty(true);
  };

  // --- save
  const save = async () => {
    for (const r of secRows) {
      for (const x of r.extras || []) {
        if (x.productPick && !x.link) return toast.error(`Choose the product for the ${r.name} picture that says “A product…”, or change its link.`);
        if (x.link === "https://") return toast.error("Type the full link, or choose “No link”.");
      }
    }
    for (const it of items) {
      if (it.productPick && !it.link) return toast.error("Choose the product for the banner that says “A product…”, or change its link.");
      if (it.link === "https://") return toast.error("Type the full link, or choose “No link”.");
    }
    setSaving(true);
    try {
      if (spot.store === "sections") {
        const sections = secRows.map((row) => {
          const own = `header:${row.headerId}`;
          let banners = [];
          if (row.isDefault) {
            // the built-in picture needs no entry; only "Hidden" has to be remembered
            if (row.status === "inactive") banners = [{ imageUrl: "default", title: row.name, linkType: "header", linkValue: row.headerId, buttonLink: "", status: "inactive" }];
          } else {
            const isHeader = row.link.startsWith("header:");
            banners = [{
              imageUrl: row.image, title: row.name,
              linkType: isHeader ? "header" : "none", linkValue: isHeader ? row.link.slice(7) : "",
              buttonLink: isHeader ? "" : row.link, status: row.status,
            }];
            if (row.link === own) banners[0].buttonLink = "";
            (row.extras || []).forEach((x) => {
              const xHeader = x.link.startsWith("header:");
              banners.push({
                imageUrl: x.image, title: row.name,
                linkType: xHeader ? "header" : "none", linkValue: xHeader ? x.link.slice(7) : "",
                buttonLink: xHeader || x.link === own ? "" : x.link, status: x.status,
              });
            });
          }
          return { headerId: row.headerId, headerName: row.name, banners };
        });
        await adminApi.setHeroConfig({ pageType: "home", categorySectionBanners: sections });
      } else if (spot.store === "seller") {
        const storeBanners = items.map((it) => ({
          imageUrl: it.image,
          title: it.extra?.title || "",
          linkUrl: it.link.startsWith("header:") ? `/category/${slugOf(it.link.slice(7))}` : it.link,
        }));
        await adminUsersApi.updateSellerStoreBanners(sellerId, { storeBanners });
      } else if (spot.store === "hero") {
        const payload = items.map((it) => {
          const isHeader = it.link.startsWith("header:");
          const keepLegacy = it.legacy && !it.legacyCleared && !it.link;
          return {
            imageUrl: it.image,
            title: it.extra?.title || "",
            subtitle: it.extra?.subtitle || "",
            linkType: keepLegacy ? it.legacy.linkType : isHeader ? "header" : "none",
            linkValue: keepLegacy ? it.legacy.linkValue : isHeader ? it.link.slice(7) : "",
            buttonLink: isHeader || keepLegacy ? "" : it.link,
            status: it.status,
          };
        });
        const body = pageId === "home" ? { pageType: "home" } : { pageType: "header", headerId: pageId.slice(4) };
        await adminApi.setHeroConfig({ ...body, banners: { items: payload } });
      } else if (spot.store === "strip") {
        const current = settings.categoriesBanner?.banners || [];
        const others = current.filter((b) => !stripTargetMatches(b));
        const target = pageId === "home" ? "all" : String(header._id);
        const mine = items.map((it) => ({
          ...(it.extra || {}),
          image: it.image,
          headerCategoryId: target,
          badgeText: it.extra?.badgeText || "PROMOTION",
          title: it.extra?.title || "",
          buttonText: it.extra?.buttonText || "Shop Now",
          buttonLink: it.link.startsWith("header:") ? `/category/${slugOf(it.link.slice(7))}` : it.link || "/",
          status: it.status,
        }));
        const clean = [...others, ...mine].map(({ _id, ...rest }) => rest);
        const isVisible = turnOnStrips ? true : settings.categoriesBanner?.isVisible !== false;
        const res = await adminApi.updateSettings({ categoriesBanner: { isVisible, banners: clean } });
        setSettings((prev) => ({ ...prev, ...(res.data?.result || {}), categoriesBanner: { ...(prev.categoriesBanner || {}), isVisible, banners: clean } }));
        setTurnOnStrips(false);
      } else {
        const banners = items.map((it) => ({
          image: it.image,
          link: it.link.startsWith("header:") ? `/category/${slugOf(it.link.slice(7))}` : it.link,
          status: it.status,
        }));
        const isVisible = settings.orderStatusBanner?.isVisible !== false;
        const res = await adminApi.updateSettings({ orderStatusBanner: { isVisible: turnOnStrips ? true : isVisible, banners } });
        setSettings((prev) => ({ ...prev, ...(res.data?.result || {}), orderStatusBanner: { isVisible: turnOnStrips ? true : isVisible, banners } }));
        setTurnOnStrips(false);
      }
      try { clearAllCache(); invalidateCache("/settings"); } catch { /* cache is optional */ }
      setDirty(false);
      toast.success("Saved. Customers will see the new banners.");
      loadSpot();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const stripsOff = spot.store === "strip" && settings?.categoriesBanner?.isVisible === false;
  const orderOff = spot.store === "order" && settings?.orderStatusBanner?.isVisible === false;
  const slots = Math.max(0, spot.max - items.length);
  const shownCount = items.filter((i) => i.status !== "inactive").length;

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[300px]"><Loader2 className="h-7 w-7 animate-spin text-indigo-600" /></div>
    );
  }

  return (
    <div className="space-y-5 pb-24">
      <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-50 rounded-xl text-indigo-600"><ImageIcon className="h-5 w-5" /></div>
            <div>
              <h1 className="text-lg font-black text-slate-900">Banner Manager</h1>
              <p className="text-xs text-slate-500">All customer banners in one place. Pick a page, add pictures, set where each opens, and put them in the order you want.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="px-5 py-2.5 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 flex items-center gap-2 cursor-pointer disabled:cursor-default"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </Card>

      <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="md:w-72">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Page</label>
            <select
              value={pageId}
              onChange={(e) => changePage(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none cursor-pointer"
            >
              {pages.map((p) => (<option key={p.id} value={p.id}>{p.label}</option>))}
            </select>
          </div>
          {pageId === "seller" && sellers && (
            <div className="md:w-64">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Seller</label>
              <select value={sellerId} onChange={(e) => changeSeller(e.target.value)} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none cursor-pointer">
                {sellers.map((sl) => (<option key={sl._id} value={sl._id}>{sl.shopName || sl.name || sl.email}</option>))}
              </select>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-xl w-fit">
            {spots.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => changeSpot(s.id)}
                className={cn("px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer", s.id === spot.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            <b className="text-slate-700">{SPOT_HINTS[`${pageId.startsWith("cat:") ? "cat" : pageId}:${spot.id}`]}</b>{" "}
            {spot.store === "sections" ? "" : spot.max === 1 ? "This place shows 1 banner." : `Up to ${spot.max} banners, shown in this order and sliding one by one.`}
            {" "}Best picture size <b>1920 × 800 px (2.4:1)</b>. The whole picture is shown on every screen, nothing is cut. A different shape (for example 16:9) also works: it shows taller and the page below moves down.
          </p>
          {spot.store !== "sections" && <button
            type="button"
            onClick={() => (slots > 0 ? setShowAdd(true) : toast.info(spot.max === 1 ? "This place shows 1 banner. Delete the old one first, or replace it." : "Maximum banners reached."))}
            className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add Banner
          </button>}
        </div>

        {(stripsOff || orderOff) && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{stripsOff ? "Banner strips are switched off for all pages." : "The order page banner is switched off."}</span>
            <button type="button" onClick={() => { setTurnOnStrips(true); setDirty(true); }} className="font-bold underline cursor-pointer">{turnOnStrips ? "Will switch on when you Save" : "Switch on"}</button>
          </div>
        )}

        {loadingSpot ? (
          <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div>
        ) : spot.store === "sections" ? (
          <div className="space-y-2">
            {secRows.map((row, i) => (
              <SectionRow key={row.uid} row={row} headers={headers} onChange={(patch) => patchSection(i, patch)} />
            ))}
            {secRows.length === 0 && <p className="text-xs text-slate-400">No categories yet.</p>}
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <ImageIcon className="h-8 w-8 text-slate-300 mx-auto mb-1.5" />
            <p className="text-sm font-bold text-slate-700">No banner here yet</p>
            <p className="text-xs text-slate-400 mt-0.5">
              {spot.store === "hero" && pageId !== "home" ? "Customers see the default picture of this category until you add one." : spot.store === "strip" && pageId === "home" ? "Customers see the built-in Quick Commerce banner until you add one." : "Customers see nothing here until you add one."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((it, i) => (
              <BannerRow key={it.uid} item={it} index={i} total={items.length} headers={headers} onChange={patchItem} onMove={moveItem} onRemove={removeItem} noStatus={spot.store === "seller"} allowExternal={spot.store !== "seller"} />
            ))}
            <p className="text-[11px] text-slate-400 pt-1">
              {shownCount} of {items.length} shown to customers.
              {spot.max === 1 && items.length > 1 ? " Only the first shown banner appears on this page." : ""}
            </p>
          </div>
        )}
      </Card>

      {dirty && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-900 text-white shadow-2xl">
          <span className="text-xs font-semibold">You have unsaved changes</span>
          <button type="button" onClick={save} disabled={saving} className="px-3 py-1 rounded-lg bg-white text-slate-900 text-xs font-bold cursor-pointer">{saving ? "Saving…" : "Save"}</button>
          <button type="button" onClick={() => { if (window.confirm("Throw away the changes?")) loadSpot(); }} className="text-xs text-slate-300 hover:text-white cursor-pointer">Undo</button>
        </div>
      )}

      {showAdd && <AddBannersModal slots={slots} onClose={() => setShowAdd(false)} onAdded={addUrls} />}
    </div>
  );
}

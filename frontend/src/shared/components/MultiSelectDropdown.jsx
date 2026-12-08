import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

/**
 * Pick many items from one dropdown (instead of a long wall of checkboxes).
 *   options   : [{ value, label, sub?, image? }]   sub = small grey line, image = small picture
 *   values    : the chosen values (strings), in the order the admin chose them
 *   onChange  : (nextValues: string[]) => void
 *
 * The list opens in a portal (never cut by a card), has a search box, shows a tick on the chosen rows and stays open
 * while you tick more. Chosen items can also be shown as small chips under the field (showChips), each with a remove X.
 */
export default function MultiSelectDropdown({
  options = [],
  values = [],
  onChange,
  placeholder = "Select items",
  searchPlaceholder = "Search...",
  emptyText = "Nothing found",
  loading = false,
  disabled = false,
  showChips = true,
  noun = "selected", // "3 selected"
  "data-testid": testId,
  className = "",
  triggerClassName = "", // width limit of the field only (chips below may use the full row)
}) {
  const triggerRef = useRef(null);
  const listRef = useRef(null);
  const searchRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [box, setBox] = useState(null);

  const chosen = useMemo(() => new Set((values || []).map(String)), [values]);
  const byValue = useMemo(() => new Map(options.map((o) => [String(o.value), o])), [options]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label || ""} ${o.sub || ""}`.toLowerCase().includes(q));
  }, [options, query]);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, 280), vw - 16);
    const left = Math.max(8, Math.min(r.left, vw - width - 8));
    const below = vh - r.bottom - 14;
    const above = r.top - 14;
    const up = below < 260 && above > below;
    setBox({
      left,
      width,
      up,
      top: r.bottom + 6,
      bottom: vh - r.top + 6,
      maxHeight: Math.max(200, Math.min(420, up ? above : below)),
    });
  }, []);

  const openList = () => {
    if (disabled) return;
    place();
    setOpen(true);
  };
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onScroll = (e) => {
      if (listRef.current && e.target instanceof Node && listRef.current.contains(e.target)) return;
      place();
    };
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || listRef.current?.contains(e.target)) return;
      close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        close();
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, place, close]);

  useLayoutEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open, box]);

  const toggle = (value) => {
    const v = String(value);
    onChange?.(chosen.has(v) ? values.map(String).filter((x) => x !== v) : [...values.map(String), v]);
  };
  const removeOne = (value) => onChange?.(values.map(String).filter((x) => x !== String(value)));
  const selectShown = () => {
    const next = [...values.map(String)];
    for (const o of shown) if (!chosen.has(String(o.value))) next.push(String(o.value));
    onChange?.(next);
  };
  const clearAll = () => onChange?.([]);

  const count = chosen.size;
  const label = loading ? "Loading..." : count > 0 ? `${count} ${noun}` : placeholder;

  return (
    <div className={`space-y-2.5 ${className}`} data-testid={testId ? `${testId}-wrap` : undefined}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        data-testid={testId}
        data-count={count}
        onClick={() => (open ? close() : openList())}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-4 py-3 text-left text-sm font-bold outline-none transition-all focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 ${triggerClassName} ${
          open ? "border-primary ring-2 ring-primary/20" : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <span className={`min-w-0 flex-1 truncate ${count > 0 ? "text-slate-900" : "text-slate-500"}`}>{label}</span>
        <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180 text-primary" : ""}`} />
      </button>

      {showChips && count > 0 && (
        <div className="flex flex-wrap gap-2" data-testid={testId ? `${testId}-chips` : undefined}>
          {[...chosen].map((v) => {
            const o = byValue.get(v);
            return (
              <span key={v} className="inline-flex max-w-[20rem] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-1 pl-1.5 pr-1 text-xs font-bold text-slate-800">
                {o?.image ? <img src={o.image} alt="" className="h-6 w-6 rounded-md border border-slate-200 bg-white object-contain" /> : null}
                <span className="truncate">{o?.label || "Item"}</span>
                <button type="button" onClick={() => removeOne(v)} aria-label={`Remove ${o?.label || "item"}`} className="rounded-md p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                  <X size={13} />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {open &&
        !disabled &&
        box &&
        createPortal(
          <div
            ref={listRef}
            data-testid={testId ? `${testId}-panel` : undefined}
            style={{
              position: "fixed",
              left: box.left,
              width: box.width,
              maxHeight: box.maxHeight,
              ...(box.up ? { bottom: box.bottom } : { top: box.top }),
            }}
            className="z-[300] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/15"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 p-2.5">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  data-testid={testId ? `${testId}-search` : undefined}
                  className="w-full rounded-xl bg-slate-100 py-2 pl-8 pr-3 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <button type="button" onClick={selectShown} data-testid={testId ? `${testId}-all` : undefined} className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-extrabold text-primary hover:bg-primary/10">
                Select all
              </button>
              <button type="button" onClick={clearAll} data-testid={testId ? `${testId}-none` : undefined} className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-extrabold text-slate-500 hover:bg-slate-100">
                Clear
              </button>
            </div>

            <ul role="listbox" aria-multiselectable="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              {loading ? (
                <li className="px-3 py-6 text-center text-xs font-semibold text-slate-400">Loading...</li>
              ) : shown.length === 0 ? (
                <li className="px-3 py-6 text-center text-xs font-semibold text-slate-400">{emptyText}</li>
              ) : (
                shown.map((o) => {
                  const on = chosen.has(String(o.value));
                  return (
                    <li
                      key={o.value}
                      role="option"
                      aria-selected={on}
                      data-value={o.value}
                      onClick={() => toggle(o.value)}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition-colors ${on ? "bg-primary/10" : "hover:bg-slate-100"}`}
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${on ? "border-primary bg-primary text-white" : "border-slate-300 bg-white"}`}>
                        {on && <Check size={13} strokeWidth={3} />}
                      </span>
                      {o.image !== undefined && (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                          {o.image ? <img src={o.image} alt="" className="h-full w-full object-contain p-0.5" /> : null}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-xs ${on ? "font-extrabold text-primary" : "font-bold text-slate-900"}`}>{o.label}</span>
                        {o.sub ? <span className="block truncate text-[10px] font-medium text-slate-400">{o.sub}</span> : null}
                      </span>
                    </li>
                  );
                })
              )}
            </ul>

            <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2">
              <span className="text-[11px] font-bold text-slate-500">
                {count} {noun}
              </span>
              <button type="button" onClick={close} data-testid={testId ? `${testId}-done` : undefined} className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-extrabold text-white hover:opacity-90">
                Done
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

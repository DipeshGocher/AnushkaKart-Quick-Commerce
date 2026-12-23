import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

/**
 * A dropdown that looks like the rest of the app (the browser's own <select> list is blue, ignores the theme and
 * can run off the screen on a phone). It is a drop-in replacement: same props as <select> (value, onChange,
 * disabled, className, data-testid) and the same <option value="..."> children. onChange gets { target: { value } }
 * so existing handlers keep working.
 *
 * The list is drawn in a portal with fixed position, so a card with overflow-hidden can never cut it off. It opens
 * below the field, or above it when there is no room, and never wider than the screen.
 */

const MAX_LIST_HEIGHT = 288;
const GAP = 6;
const EDGE = 8;
const MIN_LIST_WIDTH = 200; // px

const textOf = (node) =>
  React.Children.toArray(node)
    .map((n) => (typeof n === "string" || typeof n === "number" ? String(n) : ""))
    .join("");

/** Children as a flat list: a <>...</> fragment (a shared set of options) is opened up. */
const flattenOptions = (children) =>
  React.Children.toArray(children).flatMap((c) =>
    React.isValidElement(c) && c.type === React.Fragment ? flattenOptions(c.props.children) : [c]
  );

export default function ThemedSelect({
  value = "",
  onChange,
  disabled = false,
  className = "",
  children,
  placeholder = "",
  "data-testid": testId,
  id,
  ...rest
}) {
  const triggerRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [box, setBox] = useState(null); // { left, width, top, bottom, maxHeight, up }

  const options = useMemo(
    () =>
      flattenOptions(children)
        .filter((c) => React.isValidElement(c) && c.type === "option")
        .map((c) => ({
          value: String(c.props.value ?? textOf(c.props.children)),
          label: textOf(c.props.children),
          disabled: Boolean(c.props.disabled),
          swatch: c.props["data-swatch"] || "", // optional colour dot shown before the label
          hint: c.props["data-hint"] || "", // optional small grey line under the label (shown in the list only)
        })),
    [children]
  );

  const current = options.find((o) => o.value === String(value ?? ""));
  const isPlaceholder = !current || current.value === "";
  const shownLabel = current?.label || placeholder || options[0]?.label || "";

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // a narrow field (like RAM in a 3-column row) still opens a list wide enough to read the names
    const width = Math.min(Math.max(r.width, MIN_LIST_WIDTH), vw - EDGE * 2);
    const left = Math.max(EDGE, Math.min(r.left, vw - width - EDGE));
    const below = vh - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const up = below < 180 && above > below;
    const room = up ? above : below;
    setBox({
      left,
      width,
      up,
      top: r.bottom + GAP,
      bottom: vh - r.top + GAP,
      maxHeight: Math.max(120, Math.min(MAX_LIST_HEIGHT, room)),
    });
  }, []);

  const close = useCallback(() => setOpen(false), []);

  const openList = () => {
    if (disabled) return;
    const idx = options.findIndex((o) => o.value === String(value ?? ""));
    setActive(idx >= 0 ? idx : options.findIndex((o) => !o.disabled));
    place();
    setOpen(true);
  };

  const pick = (opt) => {
    if (!opt || opt.disabled) return;
    setOpen(false);
    if (opt.value !== String(value ?? "")) onChange?.({ target: { value: opt.value } });
    triggerRef.current?.focus();
  };

  // keep the list glued to the field while the page scrolls or the window changes size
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
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, place, close]);

  // scroll the highlighted row into view
  useLayoutEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, box]);

  const move = (dir) => {
    if (options.length === 0) return;
    let i = active;
    for (let n = 0; n < options.length; n += 1) {
      i = (i + dir + options.length) % options.length;
      if (!options[i].disabled) {
        setActive(i);
        return;
      }
    }
  };

  const onKeyDown = (e) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(options[active]);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        data-testid={testId}
        data-value={String(value ?? "")}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        className={`${className} flex items-center justify-between gap-2 text-left ${open ? "ring-2 ring-primary/30" : ""}`}
        {...rest}
      >
        <span className={`min-w-0 flex-1 truncate ${isPlaceholder ? "text-slate-500" : "text-slate-900"}`}>{shownLabel}</span>
        <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180 text-primary" : ""}`} />
      </button>

      {open &&
        !disabled &&
        box &&
        createPortal(
          <ul
            ref={listRef}
            role="listbox"
            data-testid={testId ? `${testId}-list` : undefined}
            style={{
              position: "fixed",
              left: box.left,
              width: box.width,
              maxHeight: box.maxHeight,
              ...(box.up ? { bottom: box.bottom } : { top: box.top }),
            }}
            className="z-[3000] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl shadow-slate-900/15"
          >
            {options.map((o, i) => {
              const selected = o.value === String(value ?? "");
              return (
                <li
                  key={`${o.value}-${i}`}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={o.disabled || undefined}
                  data-index={i}
                  data-value={o.value}
                  onMouseEnter={() => !o.disabled && setActive(i)}
                  onClick={() => pick(o)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm leading-snug transition-colors ${
                    o.disabled
                      ? "cursor-not-allowed text-slate-300"
                      : selected
                        ? "bg-primary/10 font-extrabold text-primary"
                        : i === active
                          ? "bg-slate-100 font-bold text-slate-900"
                          : "font-semibold text-slate-700"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 break-words">
                    {o.swatch && <span className="h-3 w-3 shrink-0 rounded-full border border-slate-300" style={{ background: o.swatch }} />}
                    <span className="min-w-0">
                      {o.label}
                      {o.hint && <span className="block text-[11px] font-medium leading-snug text-slate-500">{o.hint}</span>}
                    </span>
                  </span>
                  {selected && <Check size={16} className="shrink-0 text-primary" />}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </>
  );
}

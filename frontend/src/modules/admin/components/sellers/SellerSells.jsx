import React from "react";

const plural = (n) => `${n} product${n === 1 ? "" : "s"}`;

/**
 * What a seller sells, highlighted for the admin.
 *   detail: [{ name, productCount }]  what he chose at signup (productCount = live products there, null = not known)
 *   extra:  [{ name, productCount }]  Headers he really sells in but did NOT choose
 *   row:  small chips in the table
 *   full: a box with a short sentence for each group (seller profile window)
 */
const SellerSells = ({ detail = [], extra = [], variant = "row" }) => {
  const chosen = Array.isArray(detail) ? detail : [];
  const notChosen = Array.isArray(extra) ? extra : [];

  if (chosen.length === 0 && notChosen.length === 0) {
    return variant === "full" ? (
      <p className="text-xs font-medium text-slate-400" data-testid="seller-sells-empty">The seller has not said what he sells.</p>
    ) : null;
  }

  const chip = (item, kind) => {
    const known = item.productCount !== null && item.productCount !== undefined;
    const none = kind === "chosen" && known && item.productCount === 0;
    const tone =
      kind === "extra"
        ? "bg-amber-100 text-amber-800 ring-amber-300"
        : none
          ? "bg-slate-100 text-slate-500 ring-slate-200"
          : "bg-indigo-600 text-white ring-indigo-700";
    const size = variant === "full" ? "px-3 py-1.5 text-xs" : "px-2 py-0.5 text-[10px]";
    return (
      <span
        key={`${kind}-${item.name}`}
        data-testid={`sells-${kind}-${item.name}`}
        data-kind={kind}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-bold ring-1 ${size} ${tone}`}
      >
        {item.name}
        {known && <span className="opacity-80">· {none ? "no products yet" : item.productCount}</span>}
      </span>
    );
  };

  if (variant === "row") {
    return (
      <div className="mt-1.5 flex flex-wrap gap-1" data-testid="seller-sells-row">
        {chosen.map((c) => chip(c, "chosen"))}
        {notChosen.map((c) => chip(c, "extra"))}
      </div>
    );
  }

  const live = chosen.filter((c) => c.productCount > 0).length;
  return (
    <div className="space-y-3" data-testid="seller-sells-full">
      <div>
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Chosen when he registered</p>
        <div className="mt-1.5 flex flex-wrap gap-2">{chosen.length ? chosen.map((c) => chip(c, "chosen")) : <span className="text-xs text-slate-400">Nothing chosen</span>}</div>
        {chosen.length > 0 && chosen.every((c) => c.productCount !== null && c.productCount !== undefined) && (
          <p className="mt-1.5 text-[11px] font-medium text-slate-500">
            {live === 0
              ? "He has no live products in these yet."
              : `He has live products in ${live} of ${chosen.length}. The number is how many products he has on sale there.`}
          </p>
        )}
      </div>
      {notChosen.length > 0 && (
        <div data-testid="seller-sells-extra">
          <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">Also selling (not chosen when he registered)</p>
          <div className="mt-1.5 flex flex-wrap gap-2">{notChosen.map((c) => chip(c, "extra"))}</div>
          <p className="mt-1.5 text-[11px] font-medium text-amber-700">
            {notChosen.map((c) => `${c.name}: ${plural(c.productCount)}`).join(", ")}. Please check that this is fine.
          </p>
        </div>
      )}
    </div>
  );
};

export default SellerSells;

import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

/** "Visit the Samsung Store" - above the product title. Opens the Brand Store page (/brand/<url>). */
export function BrandStoreLink({ product, onNavigate }) {
  const store = product?.brandStore;
  if (!store?.slug) return null;
  return (
    <Link
      to={`/brand/${store.slug}`}
      onClick={onNavigate}
      data-testid="brand-store-link"
      className="mb-1 inline-flex items-center gap-1 text-[13px] font-bold text-blue-600 hover:underline"
    >
      Visit the {store.storeName || `${store.name} Store`}
      <ChevronRight size={14} strokeWidth={2.5} />
    </Link>
  );
}

/** Refurbished phone facts: condition, battery health, warranty. Shows nothing for other products. */
export function RefurbishedInfo({ product }) {
  if (product?.conditionType !== "refurbished") return null;
  const d = product.refurbishedDetails || {};
  const facts = [];
  if (d.grade) facts.push(d.grade);
  if (d.batteryHealth) facts.push(`${d.batteryHealth}% battery health`);
  if (d.warrantyMonths !== undefined && d.warrantyMonths !== null && d.warrantyMonths !== "") {
    facts.push(Number(d.warrantyMonths) > 0 ? `${d.warrantyMonths} month${Number(d.warrantyMonths) === 1 ? "" : "s"} warranty` : "No warranty");
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="refurbished-info">
      <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-amber-800">Refurbished</span>
      {facts.map((f) => (
        <span key={f} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
          {f}
        </span>
      ))}
    </div>
  );
}

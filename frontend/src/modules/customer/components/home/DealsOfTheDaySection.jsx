import React, { useMemo } from "react";
import ProductCard from "../shared/ProductCard";
import { pickDealProducts } from "../../utils/dealProducts";

export { pickDealProducts };

// "Deals Of The Day": a row of the normal product cards (same design as the product grids) that scrolls sideways.
export default function DealsOfTheDaySection({ products, title }) {
  const list = useMemo(() => (Array.isArray(products) ? products : []), [products]);
  if (list.length === 0) return null;
  return (
    <section className="mx-auto mt-5 w-full max-w-[1100px]" data-testid="deals-of-the-day">
      <h2 className="px-4 text-[20px] font-bold leading-[26px] tracking-tight text-slate-900">{title || "Deals Of The Day"}</h2>
      <div className="mt-2.5 flex gap-3 overflow-x-auto px-4 pb-1.5 no-scrollbar">
        {list.map((p, i) => (
          <div key={String(p._id || p.id || i)} className="w-[calc((100vw-32px-12px)/2.15)] shrink-0 md:w-[190px]">
            <ProductCard product={p} priority={i < 3} />
          </div>
        ))}
      </div>
    </section>
  );
}

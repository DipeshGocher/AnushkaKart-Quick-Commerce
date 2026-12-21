import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { customerApi } from "../../services/customerApi";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "@/core/utils/imageUtils";

// "Favourite Brands" of a header category page: the brands the admin linked to this header (Admin > Brands),
// in one row that scrolls sideways. A tap opens the Brand Store page of the brand. Nothing is shown without brands.
const cache = new Map();

export default function BrandStrip({ headerId }) {
  const navigate = useNavigate();
  const [brands, setBrands] = useState(() => cache.get(String(headerId)) || []);

  useEffect(() => {
    if (!headerId) return undefined;
    let alive = true;
    const key = String(headerId);
    setBrands(cache.get(key) || []);
    customerApi
      .getBrands({ headerId: key })
      .then((res) => {
        if (!alive) return;
        const list = res?.data?.results || res?.data?.result || res?.data || [];
        const clean = (Array.isArray(list) ? list : []).filter((b) => b && b.slug && b.name);
        cache.set(key, clean);
        setBrands(clean);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [headerId]);

  if (brands.length === 0) return null;
  return (
    <section className="mx-auto mt-5 w-full max-w-[1100px]" data-testid="brand-strip">
      <h2 className="px-4 text-[18px] font-bold leading-6 tracking-tight text-slate-900">Favourite Brands</h2>
      <div className="mt-2.5 flex gap-2.5 overflow-x-auto px-4 pb-1 no-scrollbar">
        {brands.map((b) => (
          <button
            key={String(b._id || b.slug)}
            type="button"
            aria-label={b.name}
            onClick={() => navigate(`/brand/${b.slug}`)}
            className="flex h-[calc((100vw-72px)/5*0.95)] w-[calc((100vw-72px)/5)] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-[#F6F5F1] p-[5px] cursor-pointer md:h-[100px] md:w-[104px]"
          >
            {b.logo ? (
              <img src={applyCloudinaryTransform(b.logo, IMAGE_PRESETS.CATEGORY_TILE)} alt={b.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
            ) : (
              <span className="line-clamp-2 text-center text-[10px] font-black text-slate-900">{b.name}</span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

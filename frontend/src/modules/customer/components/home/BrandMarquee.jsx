import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { customerApi } from "../../services/customerApi";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "@/core/utils/imageUtils";

// The brand logos strip of the Home page: every brand logo moves from right to left, again and again (the admin sets the
// background colour and can hide it: Admin CMS > Page Content > Home Page > Brand Strip). It pauses while the mouse is on it.
let cached = null;
let cachedAt = 0;
const SECONDS_PER_LOGO = 1.7; // the logos are bigger now, so a little more time per logo keeps the speed the same
const isHex = (v) => typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());

export default function BrandMarquee({ config }) {
  const navigate = useNavigate();
  const [brands, setBrands] = useState(cached || []);
  const hidden = config?.enabled === false;

  useEffect(() => {
    if (hidden) return undefined;
    if (cached && Date.now() - cachedAt < 300000) return undefined;
    let alive = true;
    customerApi
      .getBrands({})
      .then((res) => {
        const list = res?.data?.results || res?.data?.result || res?.data || [];
        const clean = (Array.isArray(list) ? list : []).filter((b) => b && b.slug && b.name && b.logo);
        cached = clean;
        cachedAt = Date.now();
        if (alive) setBrands(clean);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hidden]);

  if (hidden || brands.length === 0) return null;
  const bg = isHex(config?.bgColor) ? config.bgColor.trim() : "#F1F5F9";
  // two identical halves: the strip moves by exactly one half, then starts again without a jump
  const repeats = Math.max(1, Math.ceil(10 / brands.length));
  const half = Array.from({ length: repeats }).flatMap(() => brands);

  const renderHalf = (suffix) =>
    half.map((b, i) => (
      <button
        key={`${suffix}-${i}-${b.slug}`}
        type="button"
        aria-label={b.name}
        onClick={() => navigate(`/brand/${b.slug}`)}
        className="mr-4 flex h-[64px] w-[116px] shrink-0 items-center justify-center cursor-pointer md:h-[76px] md:w-[144px] md:mr-6"
      >
        <img src={applyCloudinaryTransform(b.logo, IMAGE_PRESETS.CATEGORY_TILE)} alt={b.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
      </button>
    ));

  return (
    <div className="mt-[18px] w-full overflow-hidden py-4" style={{ backgroundColor: bg }} data-testid="brand-marquee">
      <style>{`@keyframes brand-marquee-move{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.brand-marquee-track:hover{animation-play-state:paused}`}</style>
      <div
        className="brand-marquee-track flex w-max will-change-transform"
        style={{ animation: `brand-marquee-move ${Math.round(half.length * SECONDS_PER_LOGO)}s linear infinite` }}
      >
        {renderHalf("a")}
        {renderHalf("b")}
      </div>
    </div>
  );
}

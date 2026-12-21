import React from "react";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "@/core/utils/imageUtils";
import CategoryIcon from "@shared/components/CategoryIcon";

// Header categories as a grid on the home page (same as the app): the first two are big tiles,
// the others are small tiles, three in a row. A tap opens the page of that header category.
const PASTELS = ["#F1F7FF", "#F3F1FF", "#FEF7EE", "#EFFAF3", "#FEF3F5", "#EFF9FB", "#FFFAE8", "#F6F8FB"];

export const isAllHeader = (h) =>
  String(h?.slug || h?.name || "").toLowerCase() === "all" || h?._id === "all" || h?.id === "all";

function Tile({ header, index, big, compact, onClick }) {
  const bg = PASTELS[index % PASTELS.length]; // the website gives every header the same colour, so the tiles use their own soft colours
  const imageUrl = header.image && !String(header.image).includes("placeholder") ? header.image : "";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={header.name}
      data-testid={`header-tile-${compact ? "row-" : ""}${header.slug || header._id}`}
      className={`flex flex-col items-center overflow-hidden rounded-[18px] px-2 text-center transition-transform active:scale-[0.98] cursor-pointer ${compact ? "h-[128px] w-full pt-2.5" : big ? "h-[168px] pt-3" : "h-[128px] pt-2.5"}`}
      style={{ backgroundColor: bg }}
    >
      <span className={`font-bold text-[#0F172A] ${big && !compact ? "text-[17px] leading-[22px]" : "text-[12px] leading-4"} line-clamp-2`}>{header.name}</span>
      <span className="relative flex min-h-0 w-full flex-1 items-center justify-center py-1.5">
        {imageUrl ? (
          <img
            src={applyCloudinaryTransform(imageUrl, IMAGE_PRESETS.CATEGORY_TILE)}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-x-0 bottom-1.5 top-1.5 h-[calc(100%-12px)] w-full object-contain"
          />
        ) : (
          <CategoryIcon iconId={header.iconId} alt={header.name} className={big && !compact ? "h-16 w-16 text-slate-600" : "h-10 w-10 text-slate-600"} style={{ color: "#475569" }} />
        )}
      </span>
    </button>
  );
}

export default function HomeHeaderTiles({ headers, onSelect }) {
  const list = (headers || [])
    .filter((h) => h && !isAllHeader(h) && h.name)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (list.length === 0) return null;
  const bigs = list.slice(0, 2);
  const rest = list.slice(2);

  return (
    <div className="mx-auto mt-4 w-full max-w-[1100px] px-4" data-testid="home-header-tiles">
      {/* website (wide screen): every header category small, in one line, left to right, whole card visible */}
      <div className="hidden md:flex gap-3 overflow-x-auto pb-1" data-testid="home-header-tiles-row">
        {list.map((h, i) => (
          <div key={String(h._id || h.id)} className="w-[150px] shrink-0">
            <Tile header={h} index={i} compact onClick={() => onSelect?.(h)} />
          </div>
        ))}
      </div>
      {/* phone: same as the app, two big tiles + small tiles three in a row */}
      <div className="space-y-2.5 md:hidden">
      <div className={`grid gap-2.5 ${bigs.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
        {bigs.map((h, i) => (
          <Tile key={String(h._id || h.id)} header={h} index={i} big onClick={() => onSelect?.(h)} />
        ))}
      </div>
      {rest.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          {rest.map((h, i) => (
            <Tile key={String(h._id || h.id)} header={h} index={i + 2} onClick={() => onSelect?.(h)} />
          ))}
        </div>
      )}
      </div>
    </div>
  );
}

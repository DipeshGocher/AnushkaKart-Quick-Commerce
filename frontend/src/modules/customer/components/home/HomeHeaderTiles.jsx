import React from "react";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "@/core/utils/imageUtils";
import CategoryIcon from "@shared/components/CategoryIcon";

// Header categories as a grid on the home page (same as the app): the first two are big tiles,
// the others are small tiles, three in a row. A tap opens the page of that header category.
const PASTELS = ["#EAF4FF", "#EEEBFF", "#FDF1E3", "#E7F8EE", "#FDECEF", "#E8F7F9", "#FFF6D9", "#F1F5F9"];

export const isAllHeader = (h) =>
  String(h?.slug || h?.name || "").toLowerCase() === "all" || h?._id === "all" || h?.id === "all";

function Tile({ header, index, big, onClick }) {
  const bg = PASTELS[index % PASTELS.length]; // the website gives every header the same colour, so the tiles use their own soft colours
  const imageUrl = header.image && !String(header.image).includes("placeholder") ? header.image : "";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={header.name}
      data-testid={`header-tile-${header.slug || header._id}`}
      className={`flex flex-col items-center overflow-hidden rounded-[18px] px-2 text-center transition-transform active:scale-[0.98] cursor-pointer ${big ? "h-[168px] pt-3 md:h-[170px]" : "h-[128px] pt-2.5 md:h-[140px]"}`}
      style={{ backgroundColor: bg }}
    >
      <span className={`font-bold text-[#0F172A] ${big ? "text-[17px] leading-[22px] md:text-[20px]" : "text-[12px] leading-4 md:text-[14px]"} line-clamp-2`}>{header.name}</span>
      <span className="flex w-full flex-1 items-center justify-center py-1.5">
        {imageUrl ? (
          <img
            src={applyCloudinaryTransform(imageUrl, IMAGE_PRESETS.CATEGORY_TILE)}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        ) : (
          <CategoryIcon iconId={header.iconId} alt={header.name} className={big ? "h-16 w-16 text-slate-600" : "h-10 w-10 text-slate-600"} style={{ color: "#475569" }} />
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
    <div className="mx-auto mt-4 w-full max-w-[1100px] space-y-2.5 px-4" data-testid="home-header-tiles">
      <div className={`grid gap-2.5 ${bigs.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
        {bigs.map((h, i) => (
          <Tile key={String(h._id || h.id)} header={h} index={i} big onClick={() => onSelect?.(h)} />
        ))}
      </div>
      {rest.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5 md:grid-cols-4">
          {rest.map((h, i) => (
            <Tile key={String(h._id || h.id)} header={h} index={i + 2} onClick={() => onSelect?.(h)} />
          ))}
        </div>
      )}
    </div>
  );
}

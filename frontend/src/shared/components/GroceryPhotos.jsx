import React, { useRef } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export const MAX_GROCERY_PHOTOS = 8;

let photoCounter = 0;
const newId = () => `ph${Date.now().toString(36)}${(photoCounter += 1)}`;

/** Photos saved earlier (main + gallery links) as the list this component works on. */
export function photosFromProduct(mainImage, galleryImages) {
  const urls = [];
  const add = (u) => {
    if (typeof u === "string" && /^https?:\/\//i.test(u) && !urls.includes(u)) urls.push(u);
  };
  add(mainImage);
  (Array.isArray(galleryImages) ? galleryImages : []).forEach(add);
  const items = urls.map((url) => ({ id: newId(), url, preview: url }));
  return { items, mainId: items[0]?.id || null };
}

/** What the server gets: the main photo and the rest, as new files and as saved links. */
export function splitPhotos({ items = [], mainId }) {
  const main = items.find((p) => p.id === mainId) || items[0] || null;
  const rest = items.filter((p) => p !== main);
  return {
    mainFile: main?.file || null,
    mainUrl: main && !main.file ? main.url : "",
    galleryFiles: rest.filter((p) => p.file).map((p) => p.file),
    galleryUrls: rest.filter((p) => !p.file).map((p) => p.url),
  };
}

/**
 * ONE common set of photos for the whole grocery product (the pack sizes share it).
 * Select many photos at once, tick the one to show on the front (main photo), remove what is not wanted.
 * Controlled: value = { items: [{ id, file?, url?, preview }], mainId }, onChange(nextValue).
 */
export default function GroceryPhotos({ value, onChange }) {
  const inputRef = useRef(null);
  const items = value?.items || [];
  const mainId = items.some((p) => p.id === value?.mainId) ? value.mainId : items[0]?.id || null;

  const addFiles = (fileList) => {
    const room = MAX_GROCERY_PHOTOS - items.length;
    const picked = Array.from(fileList || []).filter((f) => /^image\//.test(f.type || "")).slice(0, Math.max(0, room));
    if (picked.length === 0) return;
    const fresh = picked.map((file) => ({ id: newId(), file, preview: URL.createObjectURL(file) }));
    const next = [...items, ...fresh];
    onChange({ items: next, mainId: mainId || fresh[0].id });
  };
  const remove = (id) => {
    const gone = items.find((p) => p.id === id);
    if (gone?.preview?.startsWith("blob:")) URL.revokeObjectURL(gone.preview);
    const next = items.filter((p) => p.id !== id);
    onChange({ items: next, mainId: id === mainId ? next[0]?.id || null : mainId });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3" data-testid="grocery-photos">
      <div>
        <h4 className="text-sm font-black text-slate-900">
          Product photos <span className="text-rose-500">*</span>
        </h4>
        <p className="text-xs text-slate-500 mt-0.5">
          These photos are for all pack sizes. You can select many photos at once (up to {MAX_GROCERY_PHOTOS}). Tick ✓ the photo to show on the front (home screen and product list).
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {items.map((p, i) => {
          const isMain = p.id === mainId;
          return (
            <div
              key={p.id}
              data-testid={`photo-${i}`}
              className={cn("relative h-24 w-24 overflow-hidden rounded-xl border bg-white", isMain ? "border-2 border-emerald-500" : "border-slate-200")}
            >
              <img src={p.preview} alt={`Product photo ${i + 1}`} className="h-full w-full object-contain p-1" />
              <button
                type="button"
                onClick={() => remove(p.id)}
                data-testid={`photo-remove-${i}`}
                aria-label="Remove photo"
                className="absolute right-1 top-1 h-5 w-5 rounded-full bg-rose-500 text-white flex items-center justify-center"
              >
                <X size={12} />
              </button>
              {isMain ? (
                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-emerald-600 py-0.5 text-center text-[9px] font-black uppercase text-white" data-testid={`photo-main-${i}`}>
                  ✓ Front
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onChange({ items, mainId: p.id })}
                  data-testid={`photo-pick-${i}`}
                  aria-label="Show this photo on the front"
                  title="Show this photo on the front"
                  className="absolute bottom-1 left-1 h-5 w-5 rounded-full border-2 border-slate-300 bg-white/90"
                />
              )}
            </div>
          );
        })}
        {items.length < MAX_GROCERY_PHOTOS && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            data-testid="photos-add"
            aria-label="Add photos"
            className="h-24 w-24 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-primary/50 hover:text-primary flex flex-col items-center justify-center gap-1"
          >
            <Plus size={22} />
            <span className="text-[10px] font-bold">Add photos</span>
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          data-testid="photos-input"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </section>
  );
}

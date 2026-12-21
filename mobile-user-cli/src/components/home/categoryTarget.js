import { slugify } from "../../utils/slug";

// Where a category card opens (header / main / sub category page).
export function categoryTarget(rawCat, fallbackName = "", headerFallback = null) {
  const parent = rawCat?.parentId && typeof rawCat.parentId === "object" ? rawCat.parentId : null;
  const isSub = rawCat?.type === "subcategory" || !!(parent && parent.parentId && typeof parent.parentId === "object");
  const isMain = rawCat?.type === "category" || !!parent;
  const slugOf = (c, name = "") => c?.slug || slugify(c?.name || name);
  if (isSub && parent) {
    const header = (parent.parentId && typeof parent.parentId === "object" ? parent.parentId : null) || headerFallback;
    const hSlug = slugOf(header);
    const mSlug = slugOf(parent);
    const sSlug = slugOf(rawCat, fallbackName);
    if (hSlug && mSlug) return { pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug, sub: sSlug } };
  } else if (isMain && parent) {
    const hSlug = slugOf(parent);
    const mSlug = slugOf(rawCat, fallbackName);
    if (hSlug && mSlug) return { pathname: "/category/[header]/[main]", params: { header: hSlug, main: mSlug } };
  }
  return { pathname: "/category/[header]", params: { header: rawCat?.slug || rawCat?._id || rawCat?.id || "all" } };
}

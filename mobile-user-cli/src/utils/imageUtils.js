// Same Cloudinary transforms as the web app (frontend/src/core/utils/imageUtils.js), so images load small.
const CLOUDINARY_REGEX = /res\.cloudinary\.com/i;
const UPLOAD_SEGMENT_REGEX = /\/upload\/([^/]+)\//i;

export const IMAGE_PRESETS = {
  ICON: "f_auto,q_auto,w_120",
  CATEGORY_TILE: "f_auto,q_auto,w_240",
  CATEGORY_FILL: "f_auto,q_auto,w_240,h_240,c_fill",
  PRODUCT_THUMB: "f_auto,q_auto,w_400",
  PRODUCT_DETAIL: "f_auto,q_auto,w_800",
  PRODUCT_FULL: "f_auto,q_auto,w_1200",
  BANNER: "f_auto,q_auto,w_1200",
};

export function applyCloudinaryTransform(rawUrl, params = IMAGE_PRESETS.PRODUCT_THUMB) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  if (!CLOUDINARY_REGEX.test(rawUrl)) return rawUrl;
  const match = rawUrl.match(UPLOAD_SEGMENT_REGEX);
  if (!match) return rawUrl;
  const segment = match[1] || "";
  if (segment.includes(",") || /^[a-z]{1,4}_[^/]+$/i.test(segment)) return rawUrl;
  return rawUrl.replace(UPLOAD_SEGMENT_REGEX, `/upload/${params}/$1/`);
}

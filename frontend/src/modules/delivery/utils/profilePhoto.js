export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Is this file fine as a rider's profile picture?
 * Returns the sentence to show the rider when it is not, or "" when it is fine.
 */
export function profilePhotoProblem(file) {
  if (!file) return "Please choose a picture.";
  if (!PHOTO_TYPES.includes(String(file.type || "").toLowerCase())) return "Please choose a JPG, PNG or WebP picture.";
  if (Number(file.size) > PHOTO_MAX_BYTES) return "This picture is too big. Choose one under 5 MB.";
  return "";
}

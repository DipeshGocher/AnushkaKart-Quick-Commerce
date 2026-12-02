/**
 * GST number (GSTIN) check: 15 characters, e.g. 27AAPFU0939F1ZV
 *   2 digits state code + 10 character PAN + 1 entity number + "Z" + 1 check character.
 * The last character is a checksum of the first 14, so a typing mistake is caught here.
 */
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** what the seller typed -> clean upper case text without spaces */
export const normalizeGstNumber = (value) =>
  String(value == null ? "" : value).replace(/\s+/g, "").toUpperCase();

export function gstCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const code = CHARS.indexOf(first14[i]);
    if (code < 0) return null;
    const product = code * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** -> { ok: true, value } or { ok: false, message } */
export function checkGstNumber(value) {
  const gst = normalizeGstNumber(value);
  if (!gst) return { ok: false, message: "GST number is mandatory. Please fill it." };
  if (gst.length !== 15 || !SHAPE.test(gst)) {
    return { ok: false, message: "GST number must be 15 characters, like 27AAPFU0939F1ZV." };
  }
  if (gstCheckChar(gst.slice(0, 14)) !== gst[14]) {
    return { ok: false, message: "This GST number does not look right. Please check it and type it again." };
  }
  return { ok: true, value: gst };
}

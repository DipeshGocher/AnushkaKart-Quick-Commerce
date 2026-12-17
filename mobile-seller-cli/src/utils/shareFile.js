import { cacheDirectory, EncodingType, writeAsStringAsync } from "../native/files";
import * as Sharing from "../native/sharing";

// Replacement for "download a file in the browser": write it to the cache folder and open the share sheet
// (save to Drive / Files, send on WhatsApp, open in Excel ...).
const safeName = (name) => String(name || "file").replace(/[^\w.\- ]+/g, "_");

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function toBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? B64[c & 63] : "=";
  }
  return out;
}

export async function shareFile(name, content, mimeType, dialogTitle) {
  const uri = `${cacheDirectory}${safeName(name)}`;
  if (typeof content === "string") await writeAsStringAsync(uri, content, { encoding: EncodingType.UTF8 });
  else await writeAsStringAsync(uri, toBase64(content instanceof Uint8Array ? content : new Uint8Array(content)), { encoding: EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) throw new Error("sharing-unavailable");
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: dialogTitle || name, UTI: mimeType });
  return uri;
}

export const shareCsv = (name, csvText) => shareFile(name, `\uFEFF${csvText}`, "text/csv");
export const shareXlsx = (name, bytes) =>
  shareFile(name, bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

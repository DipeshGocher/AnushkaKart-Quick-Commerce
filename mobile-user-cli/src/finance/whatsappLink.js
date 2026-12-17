import { Linking } from "react-native";

// Port of frontend/src/shared/utils/whatsappLink.js for a phone: the quotation text goes straight into the shop's chat
// in the WhatsApp app (the user only presses Send). If WhatsApp is not installed, the same wa.me link opens in the browser.

/** Pulls the number and message back out of a wa.me link made by the server. */
export function parseWhatsappUrl(url) {
  const s = String(url || "");
  const q = s.indexOf("?");
  const path = (q === -1 ? s : s.slice(0, q)).replace(/^https?:\/\//i, "").split("/").filter(Boolean);
  const query = q === -1 ? "" : s.slice(q + 1);
  const params = {};
  query.split("&").forEach((pair) => {
    if (!pair) return;
    const i = pair.indexOf("=");
    const k = decodeURIComponent(i === -1 ? pair : pair.slice(0, i));
    const v = i === -1 ? "" : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, " "));
    params[k] = v;
  });
  // wa.me/<number> keeps the number in the path; api.whatsapp.com/send?phone=<number> keeps it in the query.
  const first = path.length > 1 ? decodeURIComponent(path[1]) : "";
  const raw = first && first !== "send" ? first : params.phone || "";
  return { phone: raw.replace(/\D/g, ""), text: params.text || "" };
}

export function buildWhatsappLinks(url) {
  const { phone, text } = parseWhatsappUrl(url);
  const q = encodeURIComponent(text);
  return { phone, text, web: `https://wa.me/${phone}?text=${q}`, app: `whatsapp://send?phone=${phone}&text=${q}` };
}

/** Opens the chat in the WhatsApp app; falls back to the wa.me link. Resolves true if something opened. */
export async function openWhatsappChat(url) {
  const links = buildWhatsappLinks(url);
  try {
    await Linking.openURL(links.app);
    return true;
  } catch {
    try {
      await Linking.openURL(links.web);
      return true;
    } catch {
      return false;
    }
  }
}

// Decode the payload of a JWT (no signature check; the server is the authority).
function base64UrlDecode(input) {
  const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = globalThis.atob(padded);
  let out = "";
  for (let i = 0; i < binary.length; i += 1) out += "%" + ("00" + binary.charCodeAt(i).toString(16)).slice(-2);
  return decodeURIComponent(out);
}

export function decodeToken(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return null;
    return JSON.parse(base64UrlDecode(part));
  } catch {
    return null;
  }
}

export function isTokenExpired(token) {
  const payload = decodeToken(token);
  if (!payload?.exp) return false;
  return payload.exp * 1000 <= Date.now();
}

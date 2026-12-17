// Public, client-side values only. Never put secrets here.
import { ENV } from "./env";

const raw = ENV.API_URL || "";

function normalizeApiUrl(url) {
  const trimmed = String(url || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
}

export const API_URL = normalizeApiUrl(raw);
export const API_TIMEOUT_MS = 30000;
// The backend sends images as absolute URLs; this is only used to build a few links.
export const SITE_URL = API_URL.replace(/\/api$/, "");

if (!API_URL.startsWith("https://")) {
  // HTTPS only. A missing/invalid URL must be visible during development.
  console.warn("[config] EXPO_PUBLIC_API_URL must be an https:// URL");
}

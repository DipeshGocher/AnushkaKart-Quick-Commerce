import axios from "axios";
import { API_URL, API_TIMEOUT_MS } from "../config";
import { getToken, setToken } from "../auth/tokenStore";
import { decodeToken, isTokenExpired } from "../utils/jwt";

const client = axios.create({ baseURL: API_URL, timeout: API_TIMEOUT_MS });

let unauthorizedHandler = null;
export const setUnauthorizedHandler = (fn) => {
  unauthorizedHandler = fn;
};

client.interceptors.request.use((config) => {
  const isForm = typeof FormData !== "undefined" && config.data instanceof FormData;
  if (isForm && config.headers) {
    // Let the network layer set the multipart boundary.
    if (typeof config.headers.delete === "function") config.headers.delete("Content-Type");
    else delete config.headers["Content-Type"];
  }
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // some public lists may be kept by the phone for a few seconds; the app must see changes at once
  if (String(config.method || "get").toLowerCase() === "get") config.headers["Cache-Control"] = "no-cache";
  return config;
});

// Sliding session: the server sends a fresh token (X-Refreshed-Token) once the current one is past half
// of its life. Keep it, but only when it belongs to the same account.
function storeRefreshedToken(response) {
  try {
    const fresh = response?.headers?.["x-refreshed-token"];
    if (!fresh || typeof fresh !== "string") return;
    const next = decodeToken(fresh);
    const current = decodeToken(getToken() || "");
    if (!next || !current) return;
    if (String(current.id) !== String(next.id) || current.role !== next.role) return;
    if (!(next.exp > current.exp)) return;
    setToken(fresh);
  } catch {
    // ignore
  }
}

client.interceptors.response.use(
  (response) => {
    storeRefreshedToken(response);
    return response;
  },
  (error) => {
    // Same rule as the web app: a 401 never wipes the session by itself. Only a token that is really
    // past its expiry ends the session, so one failed call cannot log the user out.
    if (error?.response?.status === 401) {
      const token = getToken();
      if (token && isTokenExpired(token) && unauthorizedHandler) unauthorizedHandler();
    }
    return Promise.reject(error);
  },
);

export function apiErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  const msg = error?.response?.data?.message;
  if (typeof msg === "string" && msg.trim()) return msg;
  if (error?.code === "ECONNABORTED") return "The request timed out. Please try again.";
  if (!error?.response) return "No internet connection. Please check your network.";
  return fallback;
}

export default client;

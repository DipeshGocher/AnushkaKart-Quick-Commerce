import { useEffect, useMemo, useSyncExternalStore } from "react";
import { CommonActions, StackActions, createNavigationContainerRef, useFocusEffect, useRoute } from "@react-navigation/native";
import { ROUTES } from "./routes";

// A small router on top of React Navigation. The screens were written against a file-based router
// (useRouter / useLocalSearchParams / usePathname / Redirect, paths like "/product/12?x=1" and
// { pathname: "/category/[header]", params }), so this keeps that interface and the screens stay unchanged.

export const navigationRef = createNavigationContainerRef();
export { useFocusEffect };

// ---------- path table ----------
const compiled = ROUTES.map((r) => ({
  ...r,
  segs: r.path.split("/").filter(Boolean),
})).sort((a, b) => {
  // static segments first, so "/category/sub/[sub]" wins over "/category/[header]/[main]"
  const sa = a.segs.map((s) => (s.startsWith("[") ? 1 : 0));
  const sb = b.segs.map((s) => (s.startsWith("[") ? 1 : 0));
  for (let i = 0; i < Math.max(sa.length, sb.length); i++) {
    const x = sa[i] ?? 2;
    const y = sb[i] ?? 2;
    if (x !== y) return x - y;
  }
  return 0;
});
const byName = new Map(ROUTES.map((r) => [r.name, r]));

const safeDecode = (v) => {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};

function parseQuery(q) {
  const out = {};
  if (!q) return out;
  for (const part of q.split("&")) {
    if (!part) continue;
    const i = part.indexOf("=");
    const k = safeDecode((i < 0 ? part : part.slice(0, i)).replace(/\+/g, " "));
    const v = i < 0 ? "" : safeDecode(part.slice(i + 1).replace(/\+/g, " "));
    out[k] = v;
  }
  return out;
}

const stringify = (obj) =>
  Object.entries(obj || {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");

/** "/orders/5?x=1" or { pathname: "/category/[header]", params } -> { route, params } or null. */
export function resolveHref(href) {
  let path = "";
  let params = {};
  if (typeof href === "string") {
    const [p, q] = href.split("?");
    path = p;
    params = parseQuery(q);
  } else if (href && typeof href === "object") {
    path = String(href.pathname || "");
    params = { ...(href.params || {}) };
    // fill [segments] of the pattern from params
    path = path.replace(/\[([^\]]+)\]/g, (_, key) => {
      const v = params[key];
      delete params[key];
      return encodeURIComponent(String(v ?? ""));
    });
    if (path.includes("?")) {
      const [p, q] = path.split("?");
      path = p;
      params = { ...parseQuery(q), ...params };
    }
  } else {
    return null;
  }
  path = "/" + path.split("/").filter(Boolean).join("/");
  const segs = path.split("/").filter(Boolean);
  for (const r of compiled) {
    if (r.segs.length !== segs.length) continue;
    const p = {};
    let ok = true;
    for (let i = 0; i < segs.length; i++) {
      const pat = r.segs[i];
      if (pat.startsWith("[")) p[pat.slice(1, -1)] = safeDecode(segs[i]);
      else if (pat !== segs[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const merged = { ...params, ...p };
      for (const k of Object.keys(merged)) merged[k] = String(merged[k]);
      return { route: r, params: merged };
    }
  }
  return null;
}

/** The real path of a route, e.g. ("product/[id]", {id: "5"}) -> "/product/5" */
function pathFor(name, params) {
  const r = byName.get(name);
  if (!r) return "/";
  return r.path.replace(/\[([^\]]+)\]/g, (_, key) => encodeURIComponent(String(params?.[key] ?? "")));
}

// ---------- current location (pathname + params), kept in a tiny store ----------
let snapshot = { pathname: "/", params: {} };
const listeners = new Set();

function deepestRoute(state) {
  let s = state;
  let r = null;
  while (s && s.routes && s.routes.length) {
    r = s.routes[s.index ?? s.routes.length - 1];
    s = r.state;
  }
  return r;
}

export function syncNavigationState() {
  if (!navigationRef.isReady()) return;
  const r = deepestRoute(navigationRef.getRootState());
  if (!r) return;
  const params = r.params || {};
  const pathname = pathFor(r.name, params);
  if (snapshot.pathname === pathname && JSON.stringify(snapshot.params) === JSON.stringify(params)) return;
  snapshot = { pathname, params };
  listeners.forEach((l) => l());
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => snapshot;

export const usePathname = () => useSyncExternalStore(subscribe, getSnapshot).pathname;
export const useGlobalSearchParams = () => useSyncExternalStore(subscribe, getSnapshot).params;
export function useLocalSearchParams() {
  const route = useRoute();
  return route.params || EMPTY;
}
const EMPTY = Object.freeze({});

// ---------- navigation actions ----------
let pending = null; // an action asked for before the navigator was ready (for example a notification tap on cold start)
export function flushPendingNavigation() {
  if (pending && navigationRef.isReady()) {
    const fn = pending;
    pending = null;
    fn();
  }
}

// The panel (top bar + drawer + bottom nav) is one root screen, "Panel", with its own stack of pages inside it.
const rootIsOnPanel = () => {
  const s = navigationRef.getRootState();
  const top = s?.routes?.[s.index ?? s.routes.length - 1];
  return top?.name === "Panel";
};

function go(href, mode) {
  const target = resolveHref(href);
  if (!target) {
    if (__DEV__) console.warn("router: no route for", href);
    return;
  }
  const { route, params } = target;
  const root = navigationRef.getRootState();
  const onPanel = rootIsOnPanel();
  if (route.group) {
    if (!onPanel) {
      // from a full-screen page (login...) into the panel: the full-screen page is replaced, so Back never returns to it
      navigationRef.dispatch({ ...StackActions.replace("Panel", { screen: route.name, params }), target: root.key });
      return;
    }
    if (mode === "replace") navigationRef.dispatch(StackActions.replace(route.name, params));
    else if (mode === "push") navigationRef.dispatch(StackActions.push(route.name, params));
    else navigationRef.dispatch(StackActions.popTo(route.name, params)); // navigate: go back to the page if it is already open
    return;
  }
  // a full-screen page
  if (mode === "replace") navigationRef.dispatch({ ...StackActions.replace(route.name, params), target: root.key });
  else navigationRef.dispatch({ ...StackActions.push(route.name, params), target: root.key });
}

const run = (fn) => {
  if (navigationRef.isReady()) fn();
  else pending = fn;
};

export const router = {
  push: (href) => run(() => go(href, "push")),
  navigate: (href) => run(() => go(href, "navigate")),
  replace: (href) => run(() => go(href, "replace")),
  back: () => run(() => navigationRef.canGoBack() && navigationRef.goBack()),
  canGoBack: () => navigationRef.isReady() && navigationRef.canGoBack(),
  setParams: (params) => run(() => navigationRef.dispatch(CommonActions.setParams(params))),
};

export const useRouter = () => useMemo(() => router, []);

export function Redirect({ href }) {
  useEffect(() => {
    router.replace(href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** "/orders?x=1" from a route, used for deep links */
export const hrefFromUrl = (url) => {
  try {
    const m = String(url).match(/^[a-z][a-z0-9+.-]*:\/\/[^/]*(\/[^#]*)?/i);
    return m && m[1] ? m[1] : "/";
  } catch {
    return "/";
  }
};
export { stringify as queryString };

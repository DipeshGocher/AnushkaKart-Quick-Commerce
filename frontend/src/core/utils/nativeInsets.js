/**
 * Inside the Android app (a WebView) the page is drawn under the phone's own buttons
 * (back / home / recents), so the bottom navigation and the Add to cart / Buy now bar sat on top of them.
 * Browsers and iPhones report the space needed through env(safe-area-inset-bottom); the Android WebView often
 * reports 0. Then we keep a fixed gap free. The bars read it as --app-bottom-inset (see index.css).
 *
 *   ?navgap=0 (or any number of px) in the address, or localStorage "anushka:nav_gap", overrides it for testing.
 */
export const ANDROID_NAV_GAP_PX = 48; // height of the 3-button bar of Android

const STORAGE_KEY = "anushka:nav_gap";

export function isAndroidApp(win = typeof window !== "undefined" ? window : undefined) {
  if (!win) return false;
  const ua = String(win.navigator?.userAgent || "");
  if (!/Android/i.test(ua)) return false;
  return Boolean(
    /;\s*wv\)/i.test(ua) || // Android WebView
      win.Flutter ||
      win.flutter_inappwebview ||
      win.AppZeto ||
      win.Android ||
      win.Capacitor?.isNativePlatform?.() ||
      String(win.document?.referrer || "").startsWith("android-app://"),
  );
}

/** px of bottom space the page has to keep free (0 when the phone already reports it through env()). */
export function nativeBottomGap(win = typeof window !== "undefined" ? window : undefined, envInsetPx = 0) {
  if (!win) return 0;
  let override = null;
  try {
    const fromUrl = new URLSearchParams(win.location?.search || "").get("navgap");
    const fromStore = win.localStorage?.getItem(STORAGE_KEY);
    override = fromUrl ?? fromStore;
  } catch (_) { /* storage can be blocked */ }
  if (override !== null && override !== undefined && override !== "" && Number.isFinite(Number(override))) {
    return Math.max(0, Math.min(120, Number(override)));
  }
  if (!isAndroidApp(win)) return 0;
  return envInsetPx >= 8 ? 0 : ANDROID_NAV_GAP_PX;
}

function readEnvInset() {
  try {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)";
    document.body.appendChild(probe);
    const px = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    probe.remove();
    return px;
  } catch (_) {
    return 0;
  }
}

export function applyNativeInsets() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const set = () => {
    const gap = nativeBottomGap(window, readEnvInset());
    document.documentElement.style.setProperty("--native-bottom-gap", `${gap}px`);
  };
  // the bridge objects of the app can arrive a moment after the page starts
  if (document.body) set();
  else document.addEventListener("DOMContentLoaded", set, { once: true });
  window.addEventListener("load", set, { once: true });
  window.addEventListener("orientationchange", () => setTimeout(set, 300));
}

import { nativeBottomGap, isAndroidApp, ANDROID_NAV_GAP_PX } from "../../core/utils/nativeInsets";

const win = (ua, extra = {}) => ({
  navigator: { userAgent: ua },
  location: { search: "" },
  localStorage: { getItem: () => null },
  document: { referrer: "" },
  ...extra,
});
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

describe("space kept free for the phone's own buttons (Android app)", () => {
  it("the Android app (WebView) that reports no bottom space gets the gap", () => {
    expect(isAndroidApp(win(ANDROID_WEBVIEW))).toBe(true);
    expect(nativeBottomGap(win(ANDROID_WEBVIEW), 0)).toBe(ANDROID_NAV_GAP_PX);
  });

  it("the app wrapper objects are enough, even when the user agent has no wv", () => {
    expect(isAndroidApp(win(ANDROID_CHROME, { Flutter: {} }))).toBe(true);
    expect(isAndroidApp(win(ANDROID_CHROME, { flutter_inappwebview: {} }))).toBe(true);
  });

  it("when the phone already reports the space (env), nothing is added on top", () => {
    expect(nativeBottomGap(win(ANDROID_WEBVIEW), 24)).toBe(0);
  });

  it("a normal browser and an iPhone get no extra gap", () => {
    expect(isAndroidApp(win(ANDROID_CHROME))).toBe(false);
    expect(nativeBottomGap(win(ANDROID_CHROME), 0)).toBe(0);
    expect(nativeBottomGap(win(IPHONE), 0)).toBe(0);
  });

  it("?navgap= in the address (or the saved value) overrides it", () => {
    expect(nativeBottomGap(win(ANDROID_WEBVIEW, { location: { search: "?navgap=0" } }), 0)).toBe(0);
    expect(nativeBottomGap(win(ANDROID_WEBVIEW, { location: { search: "?navgap=30" } }), 0)).toBe(30);
    expect(nativeBottomGap(win(ANDROID_CHROME, { localStorage: { getItem: () => "40" } }), 0)).toBe(40);
    expect(nativeBottomGap(win(ANDROID_WEBVIEW, { location: { search: "?navgap=9999" } }), 0)).toBe(120);
    expect(nativeBottomGap(win(ANDROID_WEBVIEW, { location: { search: "?navgap=abc" } }), 0)).toBe(ANDROID_NAV_GAP_PX);
  });
});

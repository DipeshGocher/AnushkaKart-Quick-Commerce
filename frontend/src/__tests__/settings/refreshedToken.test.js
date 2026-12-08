import { storeRefreshedToken } from "../../core/api/axios";
import { STORAGE_KEYS } from "../../core/utils/storage";

// a JWT is only read (not verified) in the browser, so a hand-made one is enough
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwtOf = (claims) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.sig`;
const now = Math.floor(Date.now() / 1000);
const DAY = 86400;

describe("sliding session in the app: the renewed token is stored", () => {
  let store;
  beforeEach(() => {
    store = {};
    globalThis.window = {
      localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; },
      },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      location: { pathname: "/seller", origin: "http://localhost" },
    };
  });
  afterEach(() => { delete globalThis.window; });

  const resp = (token) => ({ headers: token ? { "x-refreshed-token": token } : {} });

  it("same person and role: the stored token is replaced by the newer one", () => {
    const oldT = jwtOf({ id: "s1", role: "seller", iat: now - 20 * DAY, exp: now + 10 * DAY });
    const newT = jwtOf({ id: "s1", role: "seller", iat: now, exp: now + 30 * DAY });
    store[STORAGE_KEYS.AUTH_SELLER] = oldT;
    expect(storeRefreshedToken(resp(newT))).toBe(true);
    expect(store[STORAGE_KEYS.AUTH_SELLER]).toBe(newT);
  });

  it("no header: nothing changes", () => {
    const oldT = jwtOf({ id: "s1", role: "seller", iat: now - 20 * DAY, exp: now + 10 * DAY });
    store[STORAGE_KEYS.AUTH_SELLER] = oldT;
    expect(storeRefreshedToken(resp(null))).toBe(false);
    expect(store[STORAGE_KEYS.AUTH_SELLER]).toBe(oldT);
  });

  it("a token of ANOTHER person is never stored over the logged-in one", () => {
    const oldT = jwtOf({ id: "s1", role: "seller", iat: now - 20 * DAY, exp: now + 10 * DAY });
    const other = jwtOf({ id: "s2", role: "seller", iat: now, exp: now + 30 * DAY });
    store[STORAGE_KEYS.AUTH_SELLER] = oldT;
    expect(storeRefreshedToken(resp(other))).toBe(false);
    expect(store[STORAGE_KEYS.AUTH_SELLER]).toBe(oldT);
  });

  it("nobody logged in for that role: nothing is stored", () => {
    const newT = jwtOf({ id: "s1", role: "seller", iat: now, exp: now + 30 * DAY });
    expect(storeRefreshedToken(resp(newT))).toBe(false);
    expect(store[STORAGE_KEYS.AUTH_SELLER]).toBeUndefined();
  });

  it("an older token never replaces a newer one", () => {
    const cur = jwtOf({ id: "a1", role: "admin", iat: now, exp: now + 30 * DAY });
    const stale = jwtOf({ id: "a1", role: "admin", iat: now - 5 * DAY, exp: now + 25 * DAY });
    store[STORAGE_KEYS.AUTH_ADMIN] = cur;
    expect(storeRefreshedToken(resp(stale))).toBe(false);
    expect(store[STORAGE_KEYS.AUTH_ADMIN]).toBe(cur);
  });

  it("garbage in the header is ignored", () => {
    expect(storeRefreshedToken(resp("not-a-token"))).toBe(false);
    expect(storeRefreshedToken(undefined)).toBe(false);
  });
});

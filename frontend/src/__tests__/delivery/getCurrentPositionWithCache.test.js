import { vi } from "vitest";

// The helper stores the last position in localStorage; give it a tiny in-memory one.
const store = new Map();
const memoryStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
vi.stubGlobal("localStorage", memoryStorage);
vi.stubGlobal("window", { localStorage: memoryStorage });

const { getCurrentPositionWithCache, saveDeliveryPartnerLocation } = await import("../../modules/delivery/utils/deliveryLastLocation");

const geo = (script) => {
  const calls = [];
  vi.stubGlobal("navigator", {
    geolocation: {
      getCurrentPosition: (ok, fail, opts) => {
        calls.push(opts);
        const step = script[calls.length - 1];
        if (step.pos) ok({ coords: { latitude: step.pos[0], longitude: step.pos[1] } });
        else fail({ code: step.code });
      },
    },
  });
  return calls;
};

describe("getCurrentPositionWithCache: why it failed, and how long it waits", () => {
  beforeEach(() => store.clear());

  it("a live fix is returned", () => {
    geo([{ pos: [22.7, 75.8] }]);
    const ok = vi.fn();
    getCurrentPositionWithCache(ok, vi.fn());
    expect(ok).toHaveBeenCalledWith({ lat: 22.7, lng: 75.8, fromCache: false });
  });

  it("blocked location with nothing saved: the failure carries the browser's code (1 = blocked)", () => {
    geo([{ code: 1 }, { code: 1 }]);
    const fail = vi.fn();
    getCurrentPositionWithCache(vi.fn(), fail);
    expect(fail).toHaveBeenCalledTimes(1);
    expect(fail.mock.calls[0][0]).toMatchObject({ code: 1 });
  });

  it("blocked location but a recent position is saved: that one is used, no failure", () => {
    saveDeliveryPartnerLocation(22.5, 75.5);
    geo([{ code: 1 }, { code: 1 }]);
    const ok = vi.fn();
    const fail = vi.fn();
    getCurrentPositionWithCache(ok, fail);
    expect(ok).toHaveBeenCalledWith({ lat: 22.5, lng: 75.5, fromCache: true });
    expect(fail).not.toHaveBeenCalled();
  });

  it("the caller can shorten the waits (first try 12 s, second try 8 s)", () => {
    const calls = geo([{ code: 3 }, { code: 3 }]);
    getCurrentPositionWithCache(vi.fn(), vi.fn(), {
      geoOptions: { enableHighAccuracy: true, maximumAge: 10000, timeout: 12000 },
      looseTimeoutMs: 8000,
    });
    expect(calls[0].timeout).toBe(12000);
    expect(calls[1].timeout).toBe(8000);
  });

  it("without options the old waits stay (20 s then 15 s)", () => {
    const calls = geo([{ code: 3 }, { code: 3 }]);
    getCurrentPositionWithCache(vi.fn(), vi.fn());
    expect(calls[0].timeout).toBe(20000);
    expect(calls[1].timeout).toBe(15000);
  });

  it("a device with no location support fails cleanly", () => {
    vi.stubGlobal("navigator", {});
    const fail = vi.fn();
    getCurrentPositionWithCache(vi.fn(), fail);
    expect(fail).toHaveBeenCalledTimes(1);
  });
});

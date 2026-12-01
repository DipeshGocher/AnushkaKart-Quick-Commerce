import { jest } from "@jest/globals";

/**
 * The delivery charge and the rider's pay depend on a distance. The distance is a real road measurement,
 * or an estimate when something is missing. Each answer carries a `source`, so the admin can see which one it was.
 */
let sellerDoc = null;
const mockGetCachedRoute = jest.fn();

jest.unstable_mockModule("../app/models/seller.js", () => ({
  default: { findById: () => ({ select: () => ({ lean: async () => sellerDoc }) }) },
}));
jest.unstable_mockModule("../app/services/mapsRouteService.js", () => ({ getCachedRoute: mockGetCachedRoute }));
jest.unstable_mockModule("../app/models/product.js", () => ({ default: { find: jest.fn() } }));
jest.unstable_mockModule("../app/models/category.js", () => ({ default: { find: jest.fn() } }));
jest.unstable_mockModule("../app/services/finance/financeSettingsService.js", () => ({ getOrCreateFinanceSettings: jest.fn() }));
jest.unstable_mockModule("../app/services/shipping/localPincodeService.js", () => ({
  isPincodeLocal: jest.fn(),
  getLocalPincodeDetails: jest.fn(),
  resolveProductDeliveryMode: jest.fn(),
  evaluateDeliveryEligibility: jest.fn(),
}));

const { computeDistanceKmForSeller } = await import("../app/services/checkoutPricingService.js");

const CUSTOMER = { lat: 22.72, lng: 75.88 };
const STORE = { type: "Point", coordinates: [75.87, 22.71] };
const ask = (over = {}) =>
  computeDistanceKmForSeller({ sellerId: "507f1f77bcf86cd799439011", addressLocation: CUSTOMER, isLocal: true, ...over });

describe("delivery distance: where the number comes from", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sellerDoc = { location: STORE, shopName: "Shop" };
  });

  it("a measured road distance is used as it is", async () => {
    mockGetCachedRoute.mockResolvedValue({ distanceMeters: 4600, duration: 600, polyline: "x" });
    const r = await ask();
    expect(r.distanceKm).toBe(4.6);
    expect(r.source).toBe("route");
  });

  it("a very short trip is billed as 1 km, still a real measurement", async () => {
    mockGetCachedRoute.mockResolvedValue({ distanceMeters: 300, duration: 60, polyline: "x" });
    const r = await ask();
    expect(r.distanceKm).toBe(1);
    expect(r.source).toBe("route");
  });

  it("the customer's address has no map location: no distance, so only the base charge", async () => {
    const r = await ask({ addressLocation: null });
    expect(r.distanceKm).toBe(0);
    expect(r.source).toBe("no_customer_location");
    expect(mockGetCachedRoute).not.toHaveBeenCalled();
  });

  it("the store has no map pin ([0, 0] default): 5 km is assumed and nothing is measured from the sea", async () => {
    sellerDoc = { location: { type: "Point", coordinates: [0, 0] } };
    const r = await ask();
    expect(r.distanceKm).toBe(5);
    expect(r.source).toBe("no_store_location");
    expect(mockGetCachedRoute).not.toHaveBeenCalled();
  });

  it("the store has no location at all: 5 km is assumed", async () => {
    sellerDoc = {};
    const r = await ask();
    expect(r.distanceKm).toBe(5);
    expect(r.source).toBe("no_store_location");
  });

  it("the route cannot be measured: 5 km is assumed", async () => {
    mockGetCachedRoute.mockResolvedValue(null);
    expect((await ask()).source).toBe("route_unavailable");
    mockGetCachedRoute.mockRejectedValue(new Error("maps down"));
    const r = await ask();
    expect(r.distanceKm).toBe(5);
    expect(r.source).toBe("route_unavailable");
  });

  it("more than 25 km inside a local zone is billed as 5 km, and says so", async () => {
    mockGetCachedRoute.mockResolvedValue({ distanceMeters: 40000, duration: 3000, polyline: "x" });
    const r = await ask();
    expect(r.distanceKm).toBe(5);
    expect(r.source).toBe("too_far_capped");
  });

  it("a courier order uses no rider distance", async () => {
    mockGetCachedRoute.mockResolvedValue({ distanceMeters: 4600, duration: 600, polyline: "x" });
    const r = await ask({ isLocal: false });
    expect(r.distanceKm).toBe(0);
    expect(r.source).toBe("courier");
  });
});

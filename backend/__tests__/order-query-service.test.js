import { jest } from "@jest/globals";

const mockOrderFind = jest.fn();
const mockOrderCountDocuments = jest.fn();
const mockDeliveryFindById = jest.fn();
const mockSellerFind = jest.fn();
const mockDistanceMeters = jest.fn();

jest.unstable_mockModule("../app/models/order.js", () => ({
  default: {
    find: mockOrderFind,
    countDocuments: mockOrderCountDocuments,
  },
}));

jest.unstable_mockModule("../app/models/delivery.js", () => ({
  default: {
    findById: mockDeliveryFindById,
  },
}));

jest.unstable_mockModule("../app/models/seller.js", () => ({
  default: {
    find: mockSellerFind,
  },
}));

jest.unstable_mockModule("../app/utils/geoUtils.js", () => ({
  distanceMeters: mockDistanceMeters,
}));

const {
  buildSellerOrdersQuery,
  fetchAvailableOrdersForDelivery,
  UNAPPROVED_UPI_ORDER,
  UNPAID_ONLINE_ORDER,
  UNPAID_ADVANCE_ORDER,
} = await import("../app/services/orderQueryService.js");

function makeOrderQueryChain(result) {
  return {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(result),
  };
}

function makeSelectChain(result) {
  return {
    select: jest.fn().mockResolvedValue(result),
  };
}

describe("orderQueryService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("buildSellerOrdersQuery maps sidebar status values and date range", () => {
    const query = buildSellerOrdersQuery({
      role: "seller",
      userId: "seller-1",
      statusParam: "processed",
      startDate: "2026-03-01",
      endDate: "2026-03-29",
    });

    expect(query.seller).toBe("seller-1");
    expect(query.status).toEqual({ $in: ["confirmed", "packed"] });
    expect(query.createdAt.$gte).toEqual(new Date("2026-03-01"));
    expect(query.createdAt.$lte.getFullYear()).toBe(2026);
    expect(query.createdAt.$lte.getMonth()).toBe(2);
    expect(query.createdAt.$lte.getDate()).toBe(29);
    expect(query.createdAt.$lte.getHours()).toBe(23);
    expect(query.createdAt.$lte.getMinutes()).toBe(59);
    expect(query.createdAt.$lte.getSeconds()).toBe(59);
    expect(query.createdAt.$lte.getMilliseconds()).toBe(999);
  });

  test("admin lists hide unapproved UPI QR orders; only the upi-pending page shows them", () => {
    const unapproved = {
      paymentMode: "UPI_QR",
      paymentStatus: { $in: ["AWAITING_VERIFICATION", "CREATED", "REJECTED"] },
      status: { $ne: "cancelled" },
    };
    for (const statusParam of [undefined, "all", "pending", "confirmed", "processed", "delivered", "cancelled", "returned"]) {
      const q = buildSellerOrdersQuery({ role: "admin", userId: "admin-1", statusParam });
      expect(q.$nor).toEqual([UNPAID_ONLINE_ORDER, UNPAID_ADVANCE_ORDER, unapproved]);
    }

    const pendingPage = buildSellerOrdersQuery({ role: "admin", userId: "admin-1", statusParam: "upi-pending" });
    expect(pendingPage).toMatchObject(unapproved);
    expect(pendingPage.$nor).not.toContainEqual(unapproved);

    // underscore spelling used by some callers is the same page
    const alt = buildSellerOrdersQuery({ role: "admin", userId: "admin-1", statusParam: "upi_pending" });
    expect(alt.$nor).not.toContainEqual(unapproved);
  });

  test("a seller never sees an order whose UPI payment admin has not approved (even with the upi-pending filter)", () => {
    for (const statusParam of ["pending", "all", "upi-pending"]) {
      const q = buildSellerOrdersQuery({ role: "seller", userId: "seller-1", statusParam });
      expect(q.$nor).toEqual([{ ...UNPAID_ONLINE_ORDER }, { ...UNPAID_ADVANCE_ORDER }, { ...UNAPPROVED_UPI_ORDER }]);
      expect(q.seller).toBe("seller-1");
    }
  });

  test("fetchAvailableOrdersForDelivery returns requiresLocation when rider has no coordinates", async () => {
    mockDeliveryFindById.mockResolvedValue({
      _id: "rider-1",
      location: null,
    });

    const result = await fetchAvailableOrdersForDelivery({
      userId: "rider-1",
      requestedLimit: "15",
    });

    expect(result.requiresLocation).toBe(true);
    expect(result.orders).toEqual([]);
    expect(mockOrderFind).not.toHaveBeenCalled();
  });

  test("fetchAvailableOrdersForDelivery filters V2 orders by effective search radius and merges with legacy", async () => {
    mockDeliveryFindById.mockResolvedValue({
      _id: "rider-1",
      location: {
        type: "Point",
        coordinates: [77.59, 12.97],
      },
    });

    mockSellerFind.mockReturnValueOnce(
      makeSelectChain([{ _id: "seller-1" }, { _id: "seller-2" }]),
    );

    mockOrderFind.mockImplementation((query) => {
      if (query.workflowStatus) {
        return makeOrderQueryChain([
          {
            orderId: "ORD-1",
            deliverySearchMeta: { radiusMeters: 5000 },
            seller: { location: { coordinates: [77.591, 12.971] }, serviceRadius: 5 },
          },
          {
            orderId: "ORD-2",
            deliverySearchMeta: { radiusMeters: 5000 },
            seller: { location: { coordinates: [77.8, 13.2] }, serviceRadius: 1 },
          },
        ]);
      }
      return makeOrderQueryChain([
        {
          orderId: "ORD-3",
          seller: { location: { coordinates: [77.592, 12.972] } },
        },
      ]);
    });

    mockDistanceMeters
      .mockReturnValueOnce(300)
      .mockReturnValueOnce(4000);

    const result = await fetchAvailableOrdersForDelivery({
      userId: "rider-1",
      requestedLimit: "10",
    });

    expect(result.requiresLocation).toBe(false);
    expect(result.orders.map((order) => order.orderId)).toEqual(["ORD-1", "ORD-3"]);
  });
});

import { jest } from "@jest/globals";

/**
 * Local delivery is decided by PINCODE ONLY: customer pincode AND seller pincode both on the admin's active
 * local list. City / area names are labels for humans and must never decide it.
 */

// the admin's list: [pincode, city, active, estimate]
const LIST = {
  "284204": { pincode: "284204", city: "Mauranipur", isActive: true, deliveryTimeEstimate: "20-35 mins" },
  "284205": { pincode: "284205", city: "Ranipur", isActive: true, deliveryTimeEstimate: "15-25 mins" }, // another spelling on purpose
  "284206": { pincode: "284206", city: "", isActive: true, deliveryTimeEstimate: "20-35 mins" },
  "284300": { pincode: "284300", city: "Mauranipur", isActive: false, deliveryTimeEstimate: "20-35 mins" },
};

jest.unstable_mockModule("../app/models/localPincode.js", () => ({
  default: {
    findOne: jest.fn((q) => ({
      lean: async () => {
        const rec = LIST[String(q.pincode)];
        if (!rec) return null;
        if (q.isActive === true && rec.isActive !== true) return null;
        return rec;
      },
    })),
  },
}));

const { evaluateDeliveryEligibility, isPincodeLocal } = await import("../app/services/shipping/localPincodeService.js");

const ev = (customerPincode, sellerPincode, deliveryMode = "both") =>
  evaluateDeliveryEligibility({ customerPincode, sellerPincode, deliveryMode });

describe("local delivery: pincode only", () => {
  it("customer and seller both on the list -> local riders", async () => {
    const r = await ev("284204", "284204");
    expect(r.isDeliverable).toBe(true);
    expect(r.fulfillmentType).toBe("LOCAL_RIDERS");
  });

  it("two pincodes of the same town with DIFFERENT city spellings are still one local zone (the old bug)", async () => {
    const r = await ev("284204", "284205"); // "Mauranipur" vs "Ranipur"
    expect(r.fulfillmentType).toBe("LOCAL_RIDERS");
    expect((await ev("284205", "284204")).fulfillmentType).toBe("LOCAL_RIDERS");
  });

  it("a pincode with no city written is local too", async () => {
    expect((await ev("284206", "284204")).fulfillmentType).toBe("LOCAL_RIDERS");
    expect((await ev("284204", "284206")).fulfillmentType).toBe("LOCAL_RIDERS");
  });

  it("the delivery estimate comes from the customer's pincode", async () => {
    expect((await ev("284205", "284204")).deliveryEstimate).toBe("15-25 mins");
    expect((await ev("284204", "284205")).deliveryEstimate).toBe("20-35 mins");
  });

  it("quick-only items are deliverable locally with the same rule", async () => {
    const r = await ev("284204", "284205", "quick_only");
    expect(r.isDeliverable).toBe(true);
    expect(r.fulfillmentType).toBe("LOCAL_RIDERS");
  });

  it("seller not on the list -> courier (and quick-only items are blocked, not couriered)", async () => {
    const both = await ev("284204", "452001");
    expect(both.fulfillmentType).toBe("SHIPROCKET");
    expect(both.isCustomerLocal).toBe(true);
    expect(both.isSellerLocal).toBe(false);
    const quick = await ev("284204", "452001", "quick_only");
    expect(quick.isDeliverable).toBe(false);
  });

  it("customer not on the list -> courier", async () => {
    expect((await ev("110001", "284204")).fulfillmentType).toBe("SHIPROCKET");
    expect((await ev("110001", "284204", "quick_only")).isDeliverable).toBe(false);
  });

  it("a seller with no pincode never gets local delivery", async () => {
    expect((await ev("284204", "")).fulfillmentType).toBe("SHIPROCKET");
    expect((await ev("284204", undefined)).fulfillmentType).toBe("SHIPROCKET");
  });

  it("a switched-off pincode counts as not local", async () => {
    expect(await isPincodeLocal("284300")).toBe(false);
    expect((await ev("284300", "284204")).fulfillmentType).toBe("SHIPROCKET");
    expect((await ev("284204", "284300")).fulfillmentType).toBe("SHIPROCKET");
  });

  it("spaces around a pincode do not matter", async () => {
    expect((await ev(" 284204 ", "284205 ")).fulfillmentType).toBe("LOCAL_RIDERS");
  });
});

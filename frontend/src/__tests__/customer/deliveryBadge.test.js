import { DEFAULT_DELIVERY_BADGE_TEXT, deliveryBadgeLabel } from "../../modules/customer/utils/deliveryBadge.js";

describe("header badge text", () => {
  it("says 30 min unless the owner typed something else", () => {
    expect(DEFAULT_DELIVERY_BADGE_TEXT).toBe("30 min");
    expect(deliveryBadgeLabel({})).toBe("30 min");
    expect(deliveryBadgeLabel({ adminText: "" })).toBe("30 min");
    expect(deliveryBadgeLabel({ adminText: "   " })).toBe("30 min");
    expect(deliveryBadgeLabel()).toBe("30 min");
  });

  it("the owner's own words win", () => {
    expect(deliveryBadgeLabel({ adminText: " Express " })).toBe("Express");
  });
});

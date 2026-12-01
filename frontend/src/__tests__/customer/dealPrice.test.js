import { dealPriceView } from "../../modules/customer/utils/dealPrice.js";

describe("Top Deals card price", () => {
  it("no sale price (0): the normal price only, nothing struck through (the iPhone case)", () => {
    const v = dealPriceView({ name: "I phone 18 pro max", price: 1000, salePrice: 0 });
    expect(v).toEqual({ currentPrice: 1000, originalPrice: 0, hasDiscount: false, discountPercent: 0 });
  });

  it("no sale price at all (missing or empty): the normal price only", () => {
    expect(dealPriceView({ price: 1000 }).currentPrice).toBe(1000);
    expect(dealPriceView({ price: 1000, salePrice: null }).hasDiscount).toBe(false);
    expect(dealPriceView({ price: 1000, salePrice: "" }).originalPrice).toBe(0);
  });

  it("a sale price: the sale price, with the real price struck through and the % off", () => {
    expect(dealPriceView({ price: 1000, salePrice: 800 })).toEqual({
      currentPrice: 800,
      originalPrice: 1000,
      hasDiscount: true,
      discountPercent: 20,
    });
  });

  it("a sale price that is not lower than the price is ignored", () => {
    const v = dealPriceView({ price: 1000, salePrice: 1000 });
    expect(v.currentPrice).toBe(1000);
    expect(v.hasDiscount).toBe(false);
    expect(dealPriceView({ price: 1000, salePrice: 1200 }).currentPrice).toBe(1000);
  });

  it("a product priced through its variant: the variant's price (and its sale price)", () => {
    expect(dealPriceView({ price: 0, variants: [{ price: 1000, salePrice: 0 }] })).toMatchObject({ currentPrice: 1000, hasDiscount: false });
    expect(dealPriceView({ price: 0, variants: [{ price: 1000, salePrice: 900 }] })).toMatchObject({
      currentPrice: 900,
      originalPrice: 1000,
      discountPercent: 10,
    });
  });

  it("never shows 0 as the selling price of a product that has a price", () => {
    for (const p of [{ price: 500, salePrice: 0 }, { price: 500 }, { price: 500, salePrice: undefined }]) {
      expect(dealPriceView(p).currentPrice).toBe(500);
    }
  });
});

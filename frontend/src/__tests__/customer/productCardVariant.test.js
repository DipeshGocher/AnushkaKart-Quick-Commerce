import { cardVariant, cardVariantLabel } from "../../shared/utils/variantMatrix";
import { getProductPriceInfo } from "../../core/utils/productUrl";

const phone = {
  name: "P4x 5G",
  variantOptions: [
    { name: "RAM", values: ["6 GB", "8 GB"] },
    { name: "Storage", values: ["128 GB", "256 GB"] },
    { name: "Color", values: ["Green"], hasImages: true },
  ],
  variants: [
    { name: "6 / 128 / Green", options: { RAM: "6 GB", Storage: "128 GB", Color: "Green" }, price: 38999, salePrice: 23999, stock: 0 },
    { name: "8 / 256 / Green", options: { RAM: "8 GB", Storage: "256 GB", Color: "Green" }, price: 49999, salePrice: 30999, stock: 4 },
  ],
};

describe("product card: one variant name + its price", () => {
  test("phone: the card stands for the first variant in stock (same as the product page)", () => {
    expect(cardVariant(phone).options.Storage).toBe("256 GB");
    expect(cardVariantLabel(phone)).toBe("256 GB + 8 GB");
  });
  test("price and discount come from that same variant", () => {
    const p = getProductPriceInfo(phone);
    expect(p).toMatchObject({ currentPrice: 30999, originalPrice: 49999, hasDiscount: true, discountPercent: 38 });
  });
  test("Size / Color product: variant text is the variant name", () => {
    const tee = {
      variantOptions: [{ name: "Size", values: ["M", "L"] }, { name: "Color", values: ["Red"], hasImages: true }],
      variants: [{ name: "M / Red", options: { Size: "M", Color: "Red" }, price: 999, salePrice: 499, stock: 3 }],
    };
    expect(cardVariantLabel(tee)).toBe("M / Red");
  });
  test("plain variants (no options): first variant name, first variant price (unchanged)", () => {
    const milk = { price: 60, variants: [{ name: "500 ml", price: 30, salePrice: 28, stock: 5 }, { name: "1 L", price: 60, stock: 5 }] };
    expect(cardVariantLabel(milk)).toBe("500 ml");
    expect(getProductPriceInfo(milk)).toMatchObject({ currentPrice: 28, originalPrice: 30 });
  });
  test("no variants: no variant text", () => {
    expect(cardVariantLabel({ name: "Soap", price: 20 })).toBe("");
  });
});

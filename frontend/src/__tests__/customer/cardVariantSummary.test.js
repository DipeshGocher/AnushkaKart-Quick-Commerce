import { cardVariantSummary, shortList } from "../../shared/utils/variantMatrix";

const phone = {
  variantOptions: [{ name: "RAM", values: [] }, { name: "Storage", values: [] }, { name: "Color", values: [], hasImages: true }],
  variants: [
    { options: { RAM: "6 GB", Storage: "128 GB", Color: "Black" } },
    { options: { RAM: "4 GB", Storage: "64 GB", Color: "Red" } },
    { options: { RAM: "4 GB", Storage: "64 GB", Color: "Black" } },
  ],
};

describe("card variant summary (product list rows)", () => {
  it("phone: Storage + RAM choices small to big, and the colours", () => {
    expect(cardVariantSummary(phone)).toEqual({ variants: ["64 GB + 4 GB", "128 GB + 6 GB"], colors: ["Black", "Red"].sort((a, b) => 0) });
  });
  it("grocery: only the pack sizes, no colours", () => {
    const p = { variantOptions: [{ name: "Quantity", values: [] }], variants: [{ name: "250 g", options: { Quantity: "250 g" } }, { name: "1 kg", options: { Quantity: "1 kg" } }] };
    expect(cardVariantSummary(p)).toEqual({ variants: ["250 g", "1 kg"], colors: [] });
  });
  it("clothes: Size / other options, colours separate", () => {
    const p = { variantOptions: [{ name: "Size", values: [] }, { name: "Colour", values: [] }], variants: [{ options: { Size: "M", Colour: "Blue" } }, { options: { Size: "L", Colour: "Blue" } }, { options: { Size: "L", Colour: "Red" } }] };
    expect(cardVariantSummary(p)).toEqual({ variants: ["M", "L"], colors: ["Blue", "Red"] });
  });
  it("only colours: no variants line", () => {
    const p = { variantOptions: [{ name: "Color", values: [], hasImages: true }], variants: [{ options: { Color: "Black" } }, { options: { Color: "Red" } }] };
    expect(cardVariantSummary(p)).toEqual({ variants: [], colors: ["Black", "Red"] });
  });
  it("a single variant and a product without variants tell nothing", () => {
    expect(cardVariantSummary({ variantOptions: [{ name: "Quantity" }], variants: [{ options: { Quantity: "1 kg" } }] })).toEqual({ variants: [], colors: [] });
    expect(cardVariantSummary({ variants: [] })).toEqual({ variants: [], colors: [] });
    expect(cardVariantSummary(null)).toEqual({ variants: [], colors: [] });
  });
  it("old products without options: the variant names", () => {
    expect(cardVariantSummary({ variants: [{ name: "Small" }, { name: "Large" }] })).toEqual({ variants: ["Small", "Large"], colors: [] });
  });
  it("shortList cuts a long list", () => {
    expect(shortList(["a", "b", "c", "d", "e", "f"], 4)).toBe("a, b, c, d +2 more");
    expect(shortList(["a", "b"], 4)).toBe("a, b");
  });
});

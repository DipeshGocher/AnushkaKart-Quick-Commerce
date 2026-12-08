import { validateMatrix } from "../../shared/utils/variantMatrix";
import { checkMobileVariants } from "../../shared/utils/productTemplates";

const axes = [
  { name: "RAM", values: ["6 GB"], hasImages: false },
  { name: "Storage", values: ["64 GB"], hasImages: false },
  { name: "Color", values: ["Blue"], hasImages: true },
];
const card = (over = {}) => ({ options: { RAM: "6 GB", Storage: "64 GB", Color: "Blue" }, price: "15000", salePrice: "12999", stock: "10", ...over });
const form = (variants) => ({ variantOptions: axes, variants });

describe("phone variant cards: what is checked before saving", () => {
  it("a complete card passes", () => {
    expect(checkMobileVariants(form([card()]))).toBeNull();
    expect(validateMatrix(axes, [card()])).toBeNull();
  });

  it("a card with a missing RAM / Storage / Color says which one to choose, by card number", () => {
    const noRam = card({ options: { RAM: "", Storage: "64 GB", Color: "Blue" } });
    const noColor = card({ options: { RAM: "6 GB", Storage: "64 GB", Color: "" } });
    expect(checkMobileVariants(form([card(), noRam]))).toBe("Variant 2: please choose the RAM.");
    expect(checkMobileVariants(form([noColor]))).toBe("Variant 1: please choose the Color.");
    expect(validateMatrix(axes, [noRam])).toBe("Variant 1: please choose the RAM.");
  });

  it("prices and stock are still checked on a complete card", () => {
    expect(checkMobileVariants(form([card({ price: "" })]))).toMatch(/actual price/);
    expect(checkMobileVariants(form([card({ salePrice: "20000" })]))).toMatch(/can not be more/);
    expect(checkMobileVariants(form([card({ stock: "" })]))).toMatch(/stock/);
  });

  it("the same RAM + Storage + Color twice is refused", () => {
    expect(validateMatrix(axes, [card(), card()])).toMatch(/twice/);
  });
});

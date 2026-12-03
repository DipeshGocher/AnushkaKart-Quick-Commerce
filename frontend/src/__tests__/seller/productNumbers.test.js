import { checkVariantNumbers } from "../../shared/utils/productNumbers";

describe("product form: price and stock rules", () => {
  it("a good variant passes", () => {
    expect(checkVariantNumbers({ price: "100", stock: "5", salePrice: "80" })).toBeNull();
    expect(checkVariantNumbers({ price: 100, stock: 0, salePrice: "" })).toBeNull();
    expect(checkVariantNumbers({ price: "100", stock: "0", salePrice: "100" })).toBeNull();
  });
  it("price must be more than 0 (before, '0' passed)", () => {
    for (const price of ["", "0", "-5", "abc", undefined, null]) expect(checkVariantNumbers({ price, stock: "1" })).toBe("Price must be more than ₹0.");
  });
  it("stock must be a whole number, 0 or more", () => {
    for (const stock of ["", "-1", "1.5", "x", undefined]) expect(checkVariantNumbers({ price: "10", stock })).toBe("Stock must be a whole number, 0 or more.");
  });
  it("sale price cannot be above the price", () => {
    expect(checkVariantNumbers({ price: "100", stock: "1", salePrice: "101" })).toBe("Sale price cannot be more than the price.");
    expect(checkVariantNumbers({ price: "100", stock: "1", salePrice: "-1" })).toMatch(/Sale price must be 0 or more/);
  });
  it("the message names the variant when asked", () => {
    expect(checkVariantNumbers({ price: "0", stock: "1" }, "Large")).toBe("Large: Price must be more than ₹0.");
  });
});

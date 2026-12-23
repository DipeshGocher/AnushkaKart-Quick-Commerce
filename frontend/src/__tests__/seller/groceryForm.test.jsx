import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TEMPLATES, templateFor, formTypeOfHeader, lockedAxesFor, packSizeLabel, parsePackSize, checkGroceryVariants } from "../../shared/utils/productTemplates";
import { matrixSubmitParts } from "../../shared/utils/variantMatrix";
import GroceryDetailsForm from "../../shared/components/GroceryDetailsForm";

const row = (size, price, sale, stock) => ({ options: { Quantity: size }, price, salePrice: sale, stock });
const form = (variants) => ({ useOptions: true, variantOptions: [{ name: "Quantity", values: variants.map((v) => v.options.Quantity), hasImages: false }], variants });

describe("grocery form template", () => {
  it("a header is grocery only when the admin said so", () => {
    expect(formTypeOfHeader({ productFormType: "grocery" })).toBe("grocery");
    expect(formTypeOfHeader({ productFormType: "mobile" })).toBe("mobile");
    expect(formTypeOfHeader({ productFormType: "other" })).toBe("standard");
    expect(formTypeOfHeader(null)).toBe("standard");
  });
  it("has one locked Quantity option, no condition, not returnable by default", () => {
    const t = templateFor("grocery");
    expect(t.hasCondition).toBe(false);
    expect(t.defaultReturnable).toBe(false);
    expect(lockedAxesFor(t, []).map((a) => a.name)).toEqual(["Quantity"]);
    expect(lockedAxesFor(t, [{ name: "quantity", values: ["1 kg"] }])[0].values).toEqual(["1 kg"]);
  });
  it("normal and mobile templates are untouched", () => {
    expect(templateFor("standard").lockedAxes).toBeFalsy();
    expect(templateFor("mobile").lockedAxes.map((a) => a.name)).toEqual(["RAM", "Storage", "Color"]);
  });
  it("pack size label and reading", () => {
    expect(packSizeLabel(500, "g")).toBe("500 g");
    expect(packSizeLabel("1", "kg")).toBe("1 kg");
    expect(packSizeLabel("", "kg")).toBe("");
    expect(packSizeLabel("abc", "kg")).toBe("");
    expect(parsePackSize("1.5 litre")).toEqual({ amount: "1.5", unit: "L" });
    expect(parsePackSize("nonsense")).toBeNull();
  });
});

describe("checkGroceryVariants", () => {
  it("accepts good packs", () => expect(checkGroceryVariants(form([row("500 g", 45, 42, 10), row("1 kg", 81, 79, 0)]))).toBeNull());
  it.each([
    ["no pack", form([]), /at least one pack/i],
    ["no size", form([row("", 45, 42, 10)]), /pack size/i],
    ["bad unit", form([row("5 parsec", 45, 42, 10)]), /not a valid pack size/i],
    ["same size twice", form([row("1 kg", 45, 42, 10), row("1 kg", 81, 79, 5)]), /twice/i],
    ["no MRP", form([row("1 kg", "", 42, 10)]), /actual price/i],
    ["no selling price", form([row("1 kg", 45, "", 10)]), /selling price/i],
    ["selling above MRP", form([row("1 kg", 45, 50, 10)]), /more than/i],
    ["no stock", form([row("1 kg", 45, 40, "")]), /stock/i],
    ["half stock", form([row("1 kg", 45, 40, 1.5)]), /stock/i],
  ])("%s is refused", (_l, f, msg) => expect(checkGroceryVariants(f)).toMatch(msg));
});

describe("what is sent to the server", () => {
  it("one Quantity option with the pack sizes, and variants named by size", () => {
    const parts = matrixSubmitParts(form([row("500 g", 45, 42, 10), row("1 kg", 81, 79, 4)]), {});
    expect(parts.error).toBeFalsy();
    expect(JSON.parse(parts.optionsJson).map((a) => a.name)).toEqual(["Quantity"]);
    expect(parts.variants.map((v) => v.name)).toEqual(["500 g", "1 kg"]);
  });
});

describe("GroceryDetailsForm", () => {
  it("shows the optional highlight fields", () => {
    const html = renderToStaticMarkup(<GroceryDetailsForm formData={{ specifications: [{ key: "Diet", value: "Veg" }] }} setFormData={() => {}} />);
    expect(html).toContain("Product highlights");
    expect(html).toContain("Ingredients");
    expect(TEMPLATES.grocery.specFields.length).toBeGreaterThanOrEqual(5);
  });
});

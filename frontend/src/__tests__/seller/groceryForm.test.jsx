import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TEMPLATES, GROCERY_FIXED_KEYS, checkGroceryPhotos, templateFor, formTypeOfHeader, lockedAxesFor, packSizeLabel, parsePackSize, checkGroceryVariants } from "../../shared/utils/productTemplates";
import { matrixSubmitParts } from "../../shared/utils/variantMatrix";
import GroceryDetailsForm from "../../shared/components/GroceryDetailsForm";
import GroceryPhotos, { photosFromProduct, splitPhotos } from "../../shared/components/GroceryPhotos";
import { GROCERY_PACKING_PRESETS, PACKING_PRESETS, matchPreset } from "../../shared/utils/parcel";
import { iconForSpec } from "../../shared/utils/specIcons";
import { Leaf, Sprout, Wheat, Warehouse } from "lucide-react";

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
  it("shows the key details, shelf life dropdown, country, FSSAI and the add-detail button; no product code", () => {
    const html = renderToStaticMarkup(<GroceryDetailsForm formData={{ specifications: [{ key: "Diet", value: "Veg" }, { key: "Flavour", value: "Masala" }], shelfLife: "6 Months" }} setFormData={() => {}} />);
    expect(html).toContain("Key details of the product");
    for (const t of ["Type", "Veg / Non-veg", "Organic", "Ingredients", "How to store", "Shelf life", "Country of origin", "FSSAI license number", "Add detail"]) expect(html).toContain(t);
    expect(html).not.toMatch(/Product Code/i);
    // the seller's own detail (Flavour) is an extra row, the fixed ones (Diet) are not
    expect(html).toContain("Flavour");
    expect(html.match(/data-testid="extra-spec-\d"/g)).toHaveLength(1);
  });
  it("shelf life has 5-8 ready choices", () => {
    expect(TEMPLATES.grocery.shelfLifeOptions.length).toBeGreaterThanOrEqual(5);
    expect(TEMPLATES.grocery.shelfLifeOptions.length).toBeLessThanOrEqual(8);
    expect(GROCERY_FIXED_KEYS.has("diet")).toBe(true);
  });
  it("each grocery key detail gets a fitting picture on the product page", () => {
    expect(iconForSpec("Diet")).toBe(Leaf);
    expect(iconForSpec("Organic")).toBe(Sprout);
    expect(iconForSpec("Ingredients")).toBe(Wheat);
    expect(iconForSpec("Storage Instructions")).toBe(Warehouse);
  });
});

describe("grocery parcel packings", () => {
  it("are grocery related and the normal list is untouched", () => {
    const labels = GROCERY_PACKING_PRESETS.map((p) => p.label).join(" | ");
    expect(GROCERY_PACKING_PRESETS.length).toBeGreaterThanOrEqual(5);
    expect(labels).toMatch(/1 kg packet/);
    expect(labels).toMatch(/Oil/);
    expect(labels).not.toMatch(/kapde|phone/i);
    expect(PACKING_PRESETS.map((p) => p.id)).toContain("packet");
    for (const p of GROCERY_PACKING_PRESETS) {
      expect(p.length).toBeGreaterThan(0); expect(p.breadth).toBeGreaterThan(0); expect(p.height).toBeGreaterThan(0);
      expect(Math.max(p.length, p.breadth, p.height)).toBeLessThanOrEqual(100);
    }
  });
  it("a filled box is matched to the grocery packing", () => {
    const one = GROCERY_PACKING_PRESETS.find((p) => p.id === "g_1kg");
    expect(matchPreset({ length: one.length, breadth: one.breadth, height: one.height }, GROCERY_PACKING_PRESETS).id).toBe("g_1kg");
    expect(matchPreset({ length: one.length, breadth: one.breadth, height: one.height })).toBeNull();
  });
});

describe("grocery photos (one common set)", () => {
  const file = (n) => ({ name: n });
  it("saved photos load with the main one first, without duplicates", () => {
    const p = photosFromProduct("https://x/a.jpg", ["https://x/a.jpg", "https://x/b.jpg", "blob:no"]);
    expect(p.items.map((i) => i.url)).toEqual(["https://x/a.jpg", "https://x/b.jpg"]);
    expect(p.mainId).toBe(p.items[0].id);
  });
  it("splits into the main photo and the rest (files and saved links)", () => {
    const items = [{ id: "1", url: "https://x/a.jpg" }, { id: "2", file: file("n.png") }, { id: "3", url: "https://x/c.jpg" }, { id: "4", file: file("m.png") }];
    const a = splitPhotos({ items, mainId: "2" });
    expect(a.mainFile.name).toBe("n.png");
    expect(a.mainUrl).toBe("");
    expect(a.galleryFiles.map((f) => f.name)).toEqual(["m.png"]);
    expect(a.galleryUrls).toEqual(["https://x/a.jpg", "https://x/c.jpg"]);
    const b = splitPhotos({ items, mainId: "3" });
    expect(b.mainUrl).toBe("https://x/c.jpg");
    expect(b.mainFile).toBeNull();
    // no main chosen: the first photo is the main one
    expect(splitPhotos({ items, mainId: null }).mainUrl).toBe("https://x/a.jpg");
  });
  it("at least one photo is needed", () => {
    expect(checkGroceryPhotos([])).toMatch(/photo/i);
    expect(checkGroceryPhotos([{ id: "1", url: "https://x/a.jpg" }])).toBeNull();
  });
  it("shows the add button, the front tick and the remove button", () => {
    const html = renderToStaticMarkup(<GroceryPhotos value={{ items: [{ id: "1", url: "https://x/a.jpg", preview: "https://x/a.jpg" }, { id: "2", url: "https://x/b.jpg", preview: "https://x/b.jpg" }], mainId: "1" }} onChange={() => {}} />);
    expect(html).toContain("Product photos");
    expect(html).toContain("✓ Front");
    expect(html).toContain("photos-add");
    expect((html.match(/photo-remove-/g) || []).length).toBe(2);
  });
});

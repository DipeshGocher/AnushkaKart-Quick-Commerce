import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TEMPLATES, GROCERY_FIXED_KEYS, checkGroceryPhotos, packPhotoParts, packRowsFromProduct, dateInputToLabel, dateLabelToInput, templateFor, formTypeOfHeader, lockedAxesFor, packSizeLabel, parsePackSize, checkGroceryVariants } from "../../shared/utils/productTemplates";
import { matrixSubmitParts } from "../../shared/utils/variantMatrix";
import GroceryDetailsForm from "../../shared/components/GroceryDetailsForm";
import { GROCERY_PACKING_PRESETS, PACKING_PRESETS, matchPreset } from "../../shared/utils/parcel";
import { iconForSpec } from "../../shared/utils/specIcons";
import { Calendar, Leaf, Sprout, Wheat, Warehouse } from "lucide-react";
import GroceryVariantRows from "../../shared/components/GroceryVariantRows";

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
  it("shows the key details, shelf life dropdown, MFD date, FSSAI and the add-detail button; no product code, no veg/non-veg, no country", () => {
    const html = renderToStaticMarkup(<GroceryDetailsForm formData={{ specifications: [{ key: "Diet", value: "Veg" }, { key: "Manufacturing Date (MFD)", value: "20 Dec 2026" }, { key: "Flavour", value: "Masala" }], shelfLife: "6 Months" }} setFormData={() => {}} />);
    expect(html).toContain("Key details of the product");
    for (const t of ["Type", "Organic", "Ingredients", "How to store", "MFD (Manufacturing date)", "Shelf life", "FSSAI license number", "Add detail"]) expect(html).toContain(t);
    expect(html).not.toContain("Country of origin");
    expect(html).toContain('type="date"');
    expect(html).toContain('value="2026-12-20"');
    expect(html).not.toMatch(/Product Code/i);
    // the seller's own detail (Flavour) is an extra row; an old "Diet" value is not a fixed box any more, so it shows as an extra row too
    expect(html).toContain("Flavour");
    expect(html.match(/data-testid="extra-spec-\d"/g)).toHaveLength(2);
    expect(TEMPLATES.grocery.specFields.map((f) => f.key)).not.toContain("Diet");
  });
  it("shelf life has 5-8 ready choices", () => {
    expect(TEMPLATES.grocery.shelfLifeOptions.length).toBeGreaterThanOrEqual(5);
    expect(TEMPLATES.grocery.shelfLifeOptions.length).toBeLessThanOrEqual(8);
    expect(GROCERY_FIXED_KEYS.has("manufacturing date (mfd)")).toBe(true);
    expect(GROCERY_FIXED_KEYS.has("diet")).toBe(false);
  });
  it("each grocery key detail gets a fitting picture on the product page", () => {
    expect(iconForSpec("Diet")).toBe(Leaf);
    expect(iconForSpec("Manufacturing Date (MFD)")).toBe(Calendar);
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

describe("MFD date", () => {
  it("converts between the date box and the readable label", () => {
    expect(dateInputToLabel("2026-12-20")).toBe("20 Dec 2026");
    expect(dateInputToLabel("2026-01-05")).toBe("5 Jan 2026");
    expect(dateLabelToInput("20 Dec 2026")).toBe("2026-12-20");
    expect(dateLabelToInput("5 Jan 2026")).toBe("2026-01-05");
    expect(dateLabelToInput("last week")).toBe("");
    expect(dateInputToLabel("")).toBe("");
  });
});

describe("grocery photos (every pack has its own)", () => {
  const file = (n) => ({ name: n });
  const row = (id, photos) => ({ id, options: { Quantity: id }, photos });
  it("saved pack photos load per pack; an old product's own photos go to the first pack", () => {
    const a = packRowsFromProduct([{ id: "1", images: ["https://x/a.jpg", "blob:no"] }, { id: "2", images: ["https://x/b.jpg"] }], "https://x/b.jpg", []);
    expect(a.rows[0].photos.map((p) => p.url)).toEqual(["https://x/a.jpg"]);
    expect(a.rows[1].photos.map((p) => p.url)).toEqual(["https://x/b.jpg"]);
    expect(a.frontId).toBe(a.rows[1].photos[0].id);
    const old = packRowsFromProduct([{ id: "1" }, { id: "2" }], "https://x/m.jpg", ["https://x/m.jpg", "https://x/g.jpg"]);
    expect(old.rows[0].photos.map((p) => p.url)).toEqual(["https://x/m.jpg", "https://x/g.jpg"]);
    expect(old.rows[1].photos).toEqual([]);
    expect(old.frontId).toBe(old.rows[0].photos[0].id);
  });
  it("sends new files per pack, saved links in images, and the front photo", () => {
    const rows = [
      row("500 g", [{ id: "a", url: "https://x/a.jpg" }, { id: "b", file: file("b.png") }]),
      row("1 kg", [{ id: "c", file: file("c.png") }, { id: "d", file: file("d.png") }]),
    ];
    const p = packPhotoParts(rows, "d");
    expect(p.files.map((f) => f.field)).toEqual(["variantImage_0_0", "variantImage_1_0", "variantImage_1_1"]);
    expect(p.mainField).toBe("variantImage_1_1");
    expect(p.mainUrl).toBe("");
    expect(p.variants[0].images).toEqual(["https://x/a.jpg"]);
    expect(p.variants[0].photos).toBeUndefined();
    expect(p.variants[1].images).toEqual([]);
    const q = packPhotoParts(rows, "a");
    expect(q.mainUrl).toBe("https://x/a.jpg");
    expect(q.mainField).toBe("");
    // nothing ticked: the first photo is the front one
    expect(packPhotoParts(rows, null).mainUrl).toBe("https://x/a.jpg");
    expect(p.total).toBe(4);
  });
  it("at least one photo is needed (in any pack)", () => {
    expect(checkGroceryPhotos([row("500 g", []), row("1 kg", [])])).toMatch(/photo/i);
    expect(checkGroceryPhotos([row("500 g", []), row("1 kg", [{ id: "1", url: "https://x/a.jpg" }])])).toBeNull();
  });
  it("each pack card shows its photos, the front tick, the add and remove buttons", () => {
    const variants = [
      { id: "g1", options: { Quantity: "500 g" }, photos: [{ id: "1", url: "https://x/a.jpg", preview: "https://x/a.jpg" }, { id: "2", url: "https://x/b.jpg", preview: "https://x/b.jpg" }] },
      { id: "g2", options: { Quantity: "1 kg" }, photos: [] },
    ];
    const html = renderToStaticMarkup(<GroceryVariantRows variants={variants} frontId="1" onChange={() => {}} />);
    expect(html).toContain("Photos of this pack");
    expect(html).toContain("✓ Front");
    expect(html).toContain("pack-0-photos-add");
    expect(html).toContain("pack-1-photos-add");
    expect((html.match(/pack-0-photo-remove-/g) || []).length).toBe(2);
  });
});

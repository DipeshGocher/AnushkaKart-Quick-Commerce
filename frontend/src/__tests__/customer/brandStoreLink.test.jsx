import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { BrandStoreLink, RefurbishedInfo } from "../../modules/customer/components/shared/BrandStoreLink";
import VariantMatrixEditor from "../../shared/components/VariantMatrixEditor";

const link = (product) => renderToStaticMarkup(<MemoryRouter><BrandStoreLink product={product} /></MemoryRouter>);

describe("'Visit the <Brand> Store' link", () => {
  it("shows the store name above the title and goes to /brand/<url>", () => {
    const out = link({ brandStore: { name: "OnePlus", slug: "oneplus-store", storeName: "OnePlus Store" } });
    expect(out).toContain("Visit the OnePlus Store");
    expect(out).toContain('href="/brand/oneplus-store"');
  });

  it("falls back to '<name> Store' when the admin left the store name empty", () => {
    expect(link({ brandStore: { name: "Motorola", slug: "motorola-store" } })).toContain("Visit the Motorola Store");
  });

  it("shows nothing for a product without a brand store (no brand, free-text brand, brand switched off)", () => {
    expect(link({})).toBe("");
    expect(link({ brand: "Amul", brandStore: null })).toBe("");
    expect(link(null)).toBe("");
  });
});

describe("refurbished facts", () => {
  const info = (p) => renderToStaticMarkup(<RefurbishedInfo product={p} />);

  it("shows condition, battery health and warranty of a refurbished phone", () => {
    const out = info({ conditionType: "refurbished", refurbishedDetails: { grade: "Excellent (Grade A)", batteryHealth: 91, warrantyMonths: 6 } });
    expect(out).toContain("Refurbished");
    expect(out).toContain("Excellent (Grade A)");
    expect(out).toContain("91% battery health");
    expect(out).toContain("6 months warranty");
  });

  it("says 'No warranty' for 0 months and '1 month' in the singular", () => {
    expect(info({ conditionType: "refurbished", refurbishedDetails: { warrantyMonths: 0 } })).toContain("No warranty");
    expect(info({ conditionType: "refurbished", refurbishedDetails: { warrantyMonths: 1 } })).toContain("1 month warranty");
  });

  it("shows nothing for a new product", () => {
    expect(info({ conditionType: "new" })).toBe("");
    expect(info({})).toBe("");
  });
});

describe("variant editor in 'locked' (mobile) mode", () => {
  const axes = [
    { name: "RAM", values: ["8 GB"], hasImages: false },
    { name: "Storage", values: ["128 GB"], hasImages: false },
    { name: "Color", values: ["Black"], hasImages: true },
  ];
  const variants = [{ id: "v1", name: "8 GB / 128 GB / Black", options: { RAM: "8 GB", Storage: "128 GB", Color: "Black" }, price: 40000, salePrice: 35000, stock: 2, images: [] }];
  const render = (props) =>
    renderToStaticMarkup(<VariantMatrixEditor axes={axes} variants={variants} groupFiles={{}} setGroupFiles={() => {}} onChange={() => {}} onSwitchToSimple={() => {}} {...props} />);

  it("locked: the three options are plain titles; nobody can remove, rename or add an option", () => {
    const out = render({ locked: true, priceLabel: "Actual price (MRP)", saleLabel: "Selling price" });
    expect(out).toContain("vm-option-title-0");
    expect(out).not.toContain("vm-option-name-0");
    expect(out).not.toContain("vm-option-remove-0");
    expect(out).not.toContain("vm-add-other");
    expect(out).not.toContain("Use simple variants instead");
    expect(out).not.toContain("vm-photo-axis");
  });

  it("locked: RAM, Storage and Color are picked from a dropdown (no typing box, no quick-add buttons)", () => {
    const out = render({ locked: true });
    for (const i of [0, 1, 2]) {
      expect(out).toContain(`data-testid="vm-select-${i}"`);
      expect(out).not.toContain(`vm-value-input-${i}`);
      expect(out).not.toContain(`vm-quick-${i}`);
    }
    expect(out).toContain(">Add another RAM</span>"); // already one value chosen: the chip stays, the dropdown adds more
    expect(out).toContain(">Black"); // the chosen value stays as a chip
    // nothing chosen yet: the dropdown asks to select
    const empty = render({ locked: true, axes: axes.map((a) => ({ ...a, values: [] })), variants: [] });
    expect(empty).toContain(">Select RAM</span>");
    expect(empty).toContain(">Select Color</span>");
  });

  it("normal mode still has the typing box and quick-add buttons", () => {
    const out = render({});
    expect(out).toContain("vm-value-input-0");
    expect(out).not.toContain("vm-select-0");
  });

  it("locked: every combination is a card with MRP / selling price / stock (no sideways table)", () => {
    const out = render({ locked: true, priceLabel: "Actual price (MRP)", saleLabel: "Selling price" });
    expect(out).toContain("vm-cards");
    expect(out).not.toContain("<table");
    expect(out).toContain("Actual price (MRP)");
    expect(out).toContain("Selling price");
  });

  it("normal mode is unchanged: options can be renamed / removed, price table", () => {
    const out = render({});
    expect(out).toContain("vm-option-name-0");
    expect(out).toContain("vm-option-remove-0");
    expect(out).toContain("<table");
    expect(out).toContain("Use simple variants instead");
  });
});

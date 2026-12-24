import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  customTemplate,
  formTypeOfHeader,
  hasCustomForm,
  templateOfHeader,
  lockedAxesFor,
  checkCustomDetails,
  checkCustomVariants,
  checkMobilePhotos,
  setSpec,
} from "../../shared/utils/productTemplates";
import CustomDetailsForm from "../../shared/components/CustomDetailsForm";
import { draftReasonLabel } from "../../shared/utils/draftReason";

const FORM = {
  fields: [
    { label: "Processor", type: "text", options: [], required: true },
    { label: "Touch screen", type: "yesno", options: [], required: false },
    { label: "Screen size", type: "dropdown", options: ["13 inch", "14 inch"], required: true },
  ],
  variantOptions: [
    { name: "RAM", values: ["8 GB", "16 GB"], hasImages: false },
    { name: "Color", values: ["Grey"], hasImages: true },
  ],
};
const HEADER = { productFormType: "custom", customForm: FORM };

describe("custom form template of a header", () => {
  it("a header is custom only when its form was saved", () => {
    expect(formTypeOfHeader(HEADER)).toBe("custom");
    expect(hasCustomForm(HEADER)).toBe(true);
    expect(formTypeOfHeader({ productFormType: "custom" })).toBe("standard");
    expect(formTypeOfHeader({ productFormType: "custom", customForm: { fields: [], variantOptions: [] } })).toBe("standard");
    expect(formTypeOfHeader({ productFormType: "mobile", customForm: FORM })).toBe("mobile");
    expect(formTypeOfHeader({ productFormType: "standard", customForm: FORM })).toBe("standard");
  });
  it("builds locked options in the admin's order, with the photo option and the value suggestions", () => {
    const t = customTemplate(FORM);
    expect(t.lockedAxes).toEqual([
      { name: "RAM", values: [], hasImages: false },
      { name: "Color", values: [], hasImages: true },
    ]);
    expect(t.suggestions).toEqual({ RAM: ["8 GB", "16 GB"], Color: ["Grey"] });
    expect(t.photosInVariants).toBe(true);
    expect(t.requiredSpecs).toEqual(["Processor", "Screen size"]);
    expect(t.needsBrandFromList).toBe(false);
    expect(t.hasCondition).toBe(false);
    expect(lockedAxesFor(t, [{ name: "ram", values: ["8 GB"] }])[0].values).toEqual(["8 GB"]);
  });
  it("a form without a photo option keeps the Photos step", () => {
    const t = customTemplate({ fields: [], variantOptions: [{ name: "Size", values: [] }] });
    expect(t.photosInVariants).toBe(false);
  });
  it("templateOfHeader gives the right template for every kind of header", () => {
    expect(templateOfHeader(HEADER).id).toBe("custom");
    expect(templateOfHeader({ productFormType: "mobile" }).id).toBe("mobile");
    expect(templateOfHeader({ productFormType: "grocery" }).id).toBe("grocery");
    expect(templateOfHeader(undefined).id).toBe("standard");
  });
});

describe("custom form checks", () => {
  const t = customTemplate(FORM);
  const specs = (...pairs) => pairs.map(([key, value]) => ({ key, value }));
  it("required details must be filled", () => {
    expect(checkCustomDetails(t, specs(["Screen size", "14 inch"]))).toMatch(/Processor/);
    expect(checkCustomDetails(t, specs(["Processor", "i5"]))).toMatch(/Screen size/);
    expect(checkCustomDetails(t, specs(["Processor", "i5"], ["Screen size", "14 inch"]))).toBeNull();
  });
  it("a dropdown / yes-no value must be one of its choices; an optional empty field is fine", () => {
    expect(checkCustomDetails(t, specs(["Processor", "i5"], ["Screen size", "99 inch"]))).toMatch(/listed values/);
    expect(checkCustomDetails(t, specs(["Processor", "i5"], ["Screen size", "13 inch"], ["Touch screen", "maybe"]))).toMatch(/Yes or No/);
    expect(checkCustomDetails(t, specs(["Processor", "i5"], ["Screen size", "13 inch"], ["touch screen", "yes"]))).toBeNull();
  });
  const card = (o = {}) => ({ options: { RAM: "8 GB", Color: "Grey" }, price: 50000, salePrice: 45000, stock: 3, ...o });
  const f = (variants) => ({ variantOptions: [{ name: "RAM" }, { name: "Color", hasImages: true, values: ["Grey"] }], variants });
  it("every card needs all options, both prices and stock", () => {
    expect(checkCustomVariants(t, f([card()]))).toBeNull();
    expect(checkCustomVariants(t, { variantOptions: [{ name: "RAM" }], variants: [card()] })).toMatch(/RAM, Color/);
    expect(checkCustomVariants(t, f([]))).toMatch(/add a variant/i);
    expect(checkCustomVariants(t, f([card({ options: { RAM: "8 GB", Color: "" } })]))).toMatch(/choose the Color/);
    expect(checkCustomVariants(t, f([card({ price: "" })]))).toMatch(/MRP/);
    expect(checkCustomVariants(t, f([card({ salePrice: 60000 })]))).toMatch(/can not be more/);
    expect(checkCustomVariants(t, f([card({ stock: "" })]))).toMatch(/stock/);
  });
  it("every value of the photo option needs a photo; the message names the product, not a phone", () => {
    const form = f([card()]);
    expect(checkMobilePhotos(form, {}, "product")).toBe("Please add at least one photo of the Grey product.");
    expect(checkMobilePhotos(form, { Grey: [{}] }, "product")).toBeNull();
    expect(checkMobilePhotos(form, {})).toBe("Please add at least one photo of the Grey phone."); // the mobile wording is unchanged
  });
});

describe("custom details form", () => {
  const t = customTemplate(FORM);
  const html = (specifications = []) => renderToStaticMarkup(<CustomDetailsForm template={t} formData={{ specifications }} setFormData={() => {}} />);
  it("shows one input per field with a star on the required ones, and the choices", () => {
    const h = html();
    expect(h).toContain("Processor");
    expect(h).toContain("Touch screen");
    expect(h).toContain("Screen size");
    expect(h).toContain('data-testid="custom-input-0"');
    expect(h).toContain('data-testid="custom-input-2"');
    expect((h.match(/text-rose-500"> \*/g) || []).length).toBe(2);
    expect(h).toContain("More details (optional)");
  });
  it("a detail that is not a field of the form is listed under More details, a field is not", () => {
    const h = html(setSpec(setSpec([], "Processor", "i5"), "Bluetooth", "5.2"));
    expect(h).toContain('data-testid="extra-spec-0"');
    expect(h).not.toContain('data-testid="extra-spec-1"');
    expect(h).toContain("Bluetooth");
    expect(h).toContain('value="i5"');
  });
  it("a form with no fields shows only the More details box", () => {
    const h = renderToStaticMarkup(<CustomDetailsForm template={customTemplate({ fields: [], variantOptions: [{ name: "Size" }] })} formData={{ specifications: [] }} setFormData={() => {}} />);
    expect(h).not.toContain("Key details of the product");
    expect(h).toContain("More details (optional)");
  });
});

describe("draft reason words (kept after the Excel upload was removed)", () => {
  it("names the reasons", () => {
    expect(draftReasonLabel("photo")).toBe("photo needed");
    expect(draftReasonLabel("parcel")).toBe("parcel size needed");
    expect(draftReasonLabel("x")).toBe("x");
  });
});

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  TEMPLATES,
  templateFor,
  formTypeOfHeader,
  getSpec,
  setSpec,
  lockedAxesFor,
  checkMobileBrand,
  checkMobileVariants,
  checkMobileDetails,
  checkMobileForm,
  titleWithBrand,
  REFURBISHED_GRADES,
} from "../../shared/utils/productTemplates";
import BrandPicker from "../../shared/components/BrandPicker";
import MobileDetailsForm from "../../shared/components/MobileDetailsForm";

const goodVariant = { name: "8 GB / 128 GB / Black", options: { RAM: "8 GB", Storage: "128 GB", Color: "Black" }, price: 40000, salePrice: 35000, stock: 3 };
const goodMobile = (over = {}) => ({
  brandId: "b1",
  variantOptions: [{ name: "RAM" }, { name: "Storage" }, { name: "Color" }],
  variants: [goodVariant],
  specifications: [{ key: "Display", value: "6.1 inch" }, { key: "Camera", value: "50 MP" }, { key: "Battery", value: "4000 mAh" }],
  conditionType: "new",
  refurbishedDetails: {},
  ...over,
});

describe("product templates (normal / mobile form)", () => {
  it("a header is 'mobile' only when the admin said so", () => {
    expect(formTypeOfHeader({ productFormType: "mobile" })).toBe("mobile");
    expect(formTypeOfHeader({ productFormType: "standard" })).toBe("standard");
    expect(formTypeOfHeader({})).toBe("standard");
    expect(formTypeOfHeader(null)).toBe("standard");
    expect(templateFor("mobile").id).toBe("mobile");
    expect(templateFor("laptop").id).toBe("standard"); // an unknown type falls back to the normal form
  });

  it("the mobile template has RAM / Storage / Color, with photos on Color", () => {
    const axes = TEMPLATES.mobile.lockedAxes;
    expect(axes.map((a) => a.name)).toEqual(["RAM", "Storage", "Color"]);
    expect(axes.find((a) => a.name === "Color").hasImages).toBe(true);
    expect(TEMPLATES.mobile.needsBrandFromList).toBe(true);
    expect(TEMPLATES.standard.needsBrandFromList).toBe(false);
    expect(TEMPLATES.standard.lockedAxes).toBeNull();
  });

  it("lockedAxesFor keeps the values the seller already chose", () => {
    const locked = lockedAxesFor(TEMPLATES.mobile, [{ name: "ram", values: ["8 GB"] }, { name: "Size", values: ["M"] }]);
    expect(locked.map((a) => a.name)).toEqual(["RAM", "Storage", "Color"]);
    expect(locked[0].values).toEqual(["8 GB"]);
    expect(locked[1].values).toEqual([]);
    expect(lockedAxesFor(TEMPLATES.standard, [{ name: "Size", values: ["M"] }])).toEqual([{ name: "Size", values: ["M"] }]);
  });

  it("key details are read and written by name, other details stay", () => {
    const specs = [{ key: "Display", value: "6 inch" }, { key: "Color Family", value: "Dark" }];
    expect(getSpec(specs, "display")).toBe("6 inch");
    expect(getSpec(specs, "Battery")).toBe("");
    const next = setSpec(specs, "Battery", "5000 mAh");
    expect(next).toHaveLength(3);
    expect(setSpec(next, "Display", "7 inch").find((s) => s.key === "Display").value).toBe("7 inch");
    expect(setSpec(specs, "Camera", "")).toHaveLength(2); // an empty new detail is not added
    expect(specs).toHaveLength(2); // the list was not changed in place
  });

  it("a good mobile has no problem", () => {
    expect(checkMobileForm(goodMobile())).toBeNull();
  });

  it("brand must come from the list", () => {
    expect(checkMobileBrand(goodMobile({ brandId: "" }))).toMatch(/brand of this mobile/i);
  });

  it("variants: RAM, Storage, Color, MRP, selling price, stock", () => {
    expect(checkMobileVariants(goodMobile({ variantOptions: [{ name: "RAM" }, { name: "Color" }] }))).toMatch(/RAM, Storage and Color/);
    expect(checkMobileVariants(goodMobile({ variants: [] }))).toMatch(/add the RAM/i);
    expect(checkMobileVariants(goodMobile({ variants: [{ ...goodVariant, price: "" }] }))).toMatch(/actual price/i);
    expect(checkMobileVariants(goodMobile({ variants: [{ ...goodVariant, salePrice: "" }] }))).toMatch(/selling price/i);
    expect(checkMobileVariants(goodMobile({ variants: [{ ...goodVariant, salePrice: 50000 }] }))).toMatch(/can not be more than the actual price/i);
    expect(checkMobileVariants(goodMobile({ variants: [{ ...goodVariant, stock: "" }] }))).toMatch(/stock/i);
    expect(checkMobileVariants(goodMobile({ variants: [{ ...goodVariant, stock: 1.5 }] }))).toMatch(/stock/i);
    expect(checkMobileVariants(goodMobile({ variants: [{ ...goodVariant, stock: 0 }] }))).toBeNull(); // sold out is allowed
  });

  it("key details: display, camera and battery are needed, the rest is optional", () => {
    expect(checkMobileDetails(goodMobile({ specifications: [{ key: "Display", value: "x" }] }))).toMatch(/Camera, Battery/);
    expect(checkMobileDetails(goodMobile({ specifications: [] }))).toMatch(/Display, Camera, Battery/);
    expect(checkMobileDetails(goodMobile())).toBeNull();
  });

  it("refurbished: condition and warranty are needed, battery health and IMEI are optional", () => {
    const refurb = (d) => goodMobile({ conditionType: "refurbished", refurbishedDetails: d });
    expect(checkMobileDetails(refurb({}))).toMatch(/condition/i);
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[0].value }))).toMatch(/warranty/i);
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[1].value, warrantyMonths: "6" }))).toBeNull();
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[1].value, warrantyMonths: "0" }))).toBeNull(); // no warranty is a real answer
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[1].value, warrantyMonths: "61" }))).toMatch(/warranty/i);
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[1].value, warrantyMonths: "6", batteryHealth: "120" }))).toMatch(/battery health/i);
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[1].value, warrantyMonths: "6", imeiNumber: "123" }))).toMatch(/IMEI/);
    expect(checkMobileDetails(refurb({ grade: REFURBISHED_GRADES[1].value, warrantyMonths: "6", imeiNumber: "356938035643809" }))).toBeNull();
  });

  it("a new phone does not need any refurbished detail", () => {
    expect(checkMobileDetails(goodMobile({ conditionType: "new", refurbishedDetails: {} }))).toBeNull();
  });

  it("title suggestion is brand + model", () => {
    expect(titleWithBrand("Samsung", "Galaxy S24")).toBe("Samsung Galaxy S24");
    expect(titleWithBrand("Samsung", "")).toBe("Samsung");
    expect(titleWithBrand("", "")).toBe("");
  });
});

describe("BrandPicker", () => {
  const brands = [
    { _id: "b1", name: "Samsung", logo: "https://x/s.png" },
    { _id: "b2", name: "Motorola", logo: "" },
  ];
  const html = (props) => renderToStaticMarkup(<BrandPicker onChange={() => {}} {...props} />);

  it("is a dropdown with every brand of the header, and the chosen one selected", () => {
    const out = html({ brands, brandId: "b2" });
    expect(out).toContain('data-testid="brand-select"');
    expect(out).toContain('role="combobox"'); // the themed dropdown, not the blue browser list
    expect(out).toContain('data-value="b2"');
    expect(out).toContain(">Motorola</span>"); // the chosen brand is the text shown on the closed dropdown
    expect(out).not.toContain("brand-tile-"); // no big tiles any more
  });

  it("shows the logo of the chosen brand next to the dropdown", () => {
    expect(html({ brands, brandId: "b1" })).toContain('data-testid="brand-logo-preview"');
    expect(html({ brands, brandId: "b2" })).not.toContain("brand-logo-preview"); // Motorola has no logo
    expect(html({ brands })).not.toContain("brand-logo-preview");
  });

  it("a mobile asks to select the brand, a normal header says it is optional", () => {
    expect(html({ brands, mustPickFromList: true })).toContain(">Select the brand</span>");
    expect(html({ brands })).toContain(">Select brand (optional)</span>");
  });

  it("'Other brand' chosen: the dropdown shows it and a name box appears", () => {
    const out = html({ brands, brandText: "Amul" });
    expect(out).toContain('data-value="__other__"');
    expect(out).toContain(">Other brand (type the name)</span>");
    expect(out).toContain('data-testid="brand-text"');
    expect(out).toContain('value="Amul"');
  });

  it("no brand made yet: a normal header gets a plain optional text box", () => {
    const out = html({ brands: [], brandText: "Amul" });
    expect(out).toContain('data-testid="brand-text"');
    expect(out).toContain('value="Amul"');
  });

  it("no brand made yet for a mobile: tells the seller to ask the admin, no text box", () => {
    const out = html({ brands: [], mustPickFromList: true });
    expect(out).toMatch(/ask the admin/i);
    expect(out).not.toContain('data-testid="brand-text"');
  });
});

describe("MobileDetailsForm", () => {
  const render = (form) => renderToStaticMarkup(<MobileDetailsForm formData={form} setFormData={() => {}} />);

  it("shows the key details, with a star on the needed ones", () => {
    const out = render({ specifications: [{ key: "Display", value: "6.1 inch" }], conditionType: "new" });
    expect(out).toContain("Display");
    expect(out).toContain('value="6.1 inch"');
    expect(out).toContain("Processor");
    expect(out).not.toContain("refurbished-details");
  });

  it("a refurbished phone also shows condition, warranty, battery health and IMEI", () => {
    const out = render({ specifications: [], conditionType: "refurbished", refurbishedDetails: { grade: "Good (Grade B)", warrantyMonths: 3 } });
    expect(out).toContain("refurbished-details");
    expect(out).toContain('data-testid="grade-select"');
    expect(out).toContain('data-value="Good (Grade B)"');
    expect(out).toContain("Good (Grade B) - Some scratches or small dents");
    expect(out).toContain("Warranty (months)");
    expect(out).toContain("IMEI");
  });
});

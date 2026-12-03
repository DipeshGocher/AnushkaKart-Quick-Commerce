import { describe, expect, test } from "@jest/globals";
import {
  PHOTO_MANDATORY_MESSAGE,
  coercePricing,
  normalizeStatus,
  publishesWithoutPhoto,
  skuPrefix,
  stripProtectedFields,
  validatePricing,
  ProductRuleError,
} from "../app/services/product/productRules.js";
import { publishBlockedMessage } from "../app/utils/draftCheck.js";

describe("product rules: protected fields", () => {
  test("a seller loses Top Deal / Featured / Monthly kit and the server-only fields", () => {
    const p = { name: "x", isTopDeal: true, isFeatured: true, isMonthlyKit: true, isDeleted: true, draftReasons: ["x"], status: "active" };
    stripProtectedFields(p, "seller");
    expect(p).toEqual({ name: "x", status: "active" });
  });
  test("an admin keeps Top Deal / Featured but never sets isDeleted / draftReasons", () => {
    const p = { isTopDeal: true, isFeatured: true, isMonthlyKit: true, isDeleted: true, draftReasons: ["x"] };
    stripProtectedFields(p, "admin");
    expect(p).toEqual({ isTopDeal: true, isFeatured: true, isMonthlyKit: true });
  });
  test("status: Active or Draft only (case and spaces do not matter)", () => {
    const a = { status: " ACTIVE " }; normalizeStatus(a); expect(a.status).toBe("active");
    const b = { status: "Inactive" }; normalizeStatus(b); expect(b.status).toBe("inactive");
    expect(() => normalizeStatus({ status: "banned" })).toThrow(ProductRuleError);
    expect(() => normalizeStatus({ status: "" })).toThrow("Status must be Active or Draft.");
    const none = {}; normalizeStatus(none); expect(none).toEqual({});
  });
});

describe("product rules: price, sale price, stock", () => {
  test("create needs a price more than 0", () => {
    expect(validatePricing({})).toBe("Price must be more than ₹0.");
    expect(validatePricing({ price: "0" })).toBe("Price must be more than ₹0.");
    expect(validatePricing({ price: -1 })).toBe("Price must be more than ₹0.");
    expect(validatePricing({ price: "x" })).toBe("Price must be more than ₹0.");
    expect(validatePricing({ price: "" })).toBe("Price must be more than ₹0.");
    expect(validatePricing({ price: "0.5" })).toBeNull();
  });
  test("stock: a whole number, 0 or more, when sent", () => {
    expect(validatePricing({ price: 10 })).toBeNull();
    expect(validatePricing({ price: 10, stock: "0" })).toBeNull();
    for (const bad of ["-1", "1.5", "abc", ""]) expect(validatePricing({ price: 10, stock: bad })).toBe("Stock must be a whole number, 0 or more.");
  });
  test("sale price: empty / 0 = none, never above the price", () => {
    for (const ok of [undefined, "", "0", 0, "50", "100"]) expect(validatePricing({ price: 100, salePrice: ok })).toBeNull();
    expect(validatePricing({ price: 100, salePrice: "100.01" })).toBe("Sale price cannot be more than the price (₹100).");
    expect(validatePricing({ price: 100, salePrice: "-1" })).toMatch(/Sale price must be 0 or more/);
    expect(validatePricing({ price: 100, salePrice: "abc" })).toMatch(/Sale price must be 0 or more/);
  });
  test("update: only what is sent is checked, against the saved price", () => {
    const current = { price: 100 };
    expect(validatePricing({}, { current })).toBeNull();
    expect(validatePricing({ status: "inactive" }, { current })).toBeNull();
    expect(validatePricing({ salePrice: "150" }, { current })).toBe("Sale price cannot be more than the price (₹100).");
    expect(validatePricing({ price: "200", salePrice: "150" }, { current })).toBeNull();
    expect(validatePricing({ price: "0" }, { current })).toBe("Price must be more than ₹0.");
    expect(validatePricing({ stock: "-2" }, { current })).toBe("Stock must be a whole number, 0 or more.");
  });
  test("variants are checked one by one", () => {
    const v = (over) => ({ price: 100, variants: [{ name: "S", price: 10, stock: 1 }, { name: "L", price: 20, stock: 2, ...over }] });
    expect(validatePricing(v({}))).toBeNull();
    expect(validatePricing(v({ price: 0 }))).toBe("L: Price must be more than ₹0.");
    expect(validatePricing(v({ stock: -1 }))).toBe("L: Stock must be a whole number, 0 or more.");
    expect(validatePricing(v({ salePrice: 21 }))).toBe("L: Sale price cannot be more than the price (₹20).");
    expect(validatePricing({ price: 1, variants: [{ price: 5, stock: 1 }, { price: "", stock: 1 }] })).toBe("Variant 2: Price must be more than ₹0.");
  });
  test("coercePricing turns text into numbers and an empty sale price into 0", () => {
    const d = { price: "99.5", salePrice: "", stock: "3", variants: [{ name: "S", price: "10", salePrice: "", stock: "2" }] };
    coercePricing(d);
    expect(d).toEqual({ price: 99.5, salePrice: 0, stock: 3, variants: [{ name: "S", price: 10, salePrice: 0, stock: 2 }] });
  });
});

describe("product rules: photo", () => {
  const live = { status: "active" };
  test("public without any photo is refused; with a photo anywhere it is fine", () => {
    expect(publishesWithoutPhoto({ after: {}, afterStatus: "active", before: { status: "inactive" } })).toBe(true);
    expect(publishesWithoutPhoto({ after: { mainImage: "https://a/b.jpg" }, afterStatus: "active", before: null })).toBe(false);
    expect(publishesWithoutPhoto({ after: { galleryImages: ["https://a/b.jpg"] }, afterStatus: "active", before: null })).toBe(false);
    expect(publishesWithoutPhoto({ after: { variants: [{ images: ["https://a/b.jpg"] }] }, afterStatus: "active", before: null })).toBe(false);
  });
  test("a draft needs no photo", () => {
    expect(publishesWithoutPhoto({ after: {}, afterStatus: "inactive", before: null })).toBe(false);
  });
  test("a live product that never had a photo can still be edited, but one that HAD a photo cannot lose all of them", () => {
    expect(publishesWithoutPhoto({ after: {}, afterStatus: "active", before: live })).toBe(false);
    expect(publishesWithoutPhoto({ after: {}, afterStatus: "active", before: { ...live, mainImage: "https://a/b.jpg" } })).toBe(true);
  });
  test("messages", () => {
    expect(PHOTO_MANDATORY_MESSAGE).toMatch(/^Photo is mandatory\./);
    expect(publishBlockedMessage(["photo"])).toBe(PHOTO_MANDATORY_MESSAGE);
  });
  test("skuPrefix", () => {
    expect(skuPrefix("Maggi Noodles")).toBe("maggi");
    expect(skuPrefix("  ")).toBe("item");
    expect(skuPrefix("A-b c")).toBe("abc");
  });
});

import { readFileSync } from "fs";
import { suggestBrands } from "../../shared/utils/searchSuggest.js";

const brands = [
  { name: "Apple", slug: "apple" },
  { name: "AI+", slug: "ai-plus" },
  { name: "realme", slug: "realme" },
  { name: "Airtel", slug: "airtel" },
];
const slugs = (list) => list.map((b) => b.slug);

describe("brand row of the search page", () => {
  it("shows the brand the customer is typing", () => {
    expect(slugs(suggestBrands("apple", brands))).toEqual(["apple"]);
    expect(slugs(suggestBrands("app", brands))).toEqual(["apple"]);
    expect(slugs(suggestBrands("Realme p4", brands))).toEqual(["realme"]);
    expect(slugs(suggestBrands("AI nova", brands))).toContain("ai-plus");
    expect(slugs(suggestBrands("ainova", brands))).toEqual(["ai-plus"]);
  });

  it("adds the brands of the products found, once each", () => {
    const products = [{ brandStore: { name: "Apple", slug: "apple" } }, { brandStore: { name: "Vivo", slug: "vivo" } }, {}];
    expect(slugs(suggestBrands("apple", brands, products))).toEqual(["apple", "vivo"]);
    expect(slugs(suggestBrands("phone", brands, products))).toEqual(["apple", "vivo"]);
  });

  it("shows nothing for an empty box or a single stray letter", () => {
    expect(suggestBrands("  ", brands)).toEqual([]);
    expect(suggestBrands("z", brands)).toEqual([]);
    expect(suggestBrands("a", brands)).toEqual([]);
  });

  it("the app has the same file as the web", () => {
    const web = readFileSync(new URL("../../shared/utils/searchSuggest.js", import.meta.url), "utf8");
    const app = readFileSync(new URL("../../../../mobile-user-cli/src/utils/searchSuggest.js", import.meta.url), "utf8");
    expect(app).toBe(web);
  });
});

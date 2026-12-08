import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MultiSelectDropdown from "../../shared/components/MultiSelectDropdown";

const OPTIONS = [
  { value: "a", label: "Dairy", sub: "Main in Grocery" },
  { value: "b", label: "Snacks", sub: "Main in Grocery" },
  { value: "c", label: "Fruits" },
];
const html = (props) => renderToStaticMarkup(<MultiSelectDropdown options={OPTIONS} onChange={() => {}} data-testid="pick" {...props} />);

describe("multi-select dropdown (Hero & Page Banners)", () => {
  it("nothing chosen: shows the placeholder, count 0, no chips and the list is closed", () => {
    const out = html({ values: [], placeholder: "Select categories" });
    expect(out).toContain("Select categories");
    expect(out).toContain('data-count="0"');
    expect(out).toContain('aria-expanded="false"');
    expect(out).not.toContain("pick-chips");
    expect(out).not.toContain("pick-panel");
  });

  it("some chosen: the field says how many, and chips list the chosen names with a remove button", () => {
    const out = html({ values: ["a", "c"], noun: "categories selected" });
    expect(out).toContain("2 categories selected");
    expect(out).toContain('data-count="2"');
    expect(out).toContain("pick-chips");
    expect(out).toContain("Dairy");
    expect(out).toContain("Fruits");
    expect(out).not.toContain("Snacks");
    expect(out).toContain('aria-label="Remove Dairy"');
  });

  it("showChips off: only the count is shown (the page shows its own ordered list)", () => {
    const out = html({ values: ["a"], showChips: false });
    expect(out).toContain('data-count="1"');
    expect(out).not.toContain("pick-chips");
  });

  it("values that are not in the list any more are still counted (nothing is silently dropped)", () => {
    expect(html({ values: ["a", "zzz"] })).toContain('data-count="2"');
  });

  it("loading and disabled are shown", () => {
    expect(html({ values: [], loading: true })).toContain("Loading...");
    expect(html({ values: [], disabled: true })).toMatch(/disabled=""/);
  });
});

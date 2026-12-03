import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SellerSells from "../../modules/admin/components/sellers/SellerSells";

const html = (props) => renderToStaticMarkup(<SellerSells {...props} />);

describe("admin: what a seller sells (highlighted)", () => {
  it("row: chosen Headers are highlighted with their product number, the ones without products are grey", () => {
    const out = html({ detail: [{ name: "Mobiles", productCount: 12 }, { name: "Electronics", productCount: 0 }] });
    expect(out).toContain("data-testid=\"sells-chosen-Mobiles\"");
    expect(out).toMatch(/bg-indigo-600[^"]*"[^>]*>Mobiles<span[^>]*>· 12</);
    expect(out).toContain("no products yet");
    expect(out).toMatch(/sells-chosen-Electronics[^>]*bg-slate-100|bg-slate-100[^>]*sells-chosen-Electronics/);
  });

  it("row: a Header he sells in but did not choose is amber", () => {
    const out = html({ detail: [{ name: "Mobiles", productCount: 2 }], extra: [{ name: "Fashion", productCount: 3 }] });
    expect(out).toContain("data-kind=\"extra\"");
    expect(out).toMatch(/bg-amber-100[^>]*>Fashion<span[^>]*>· 3</);
  });

  it("row: an old seller (number unknown) shows only the name", () => {
    const out = html({ detail: [{ name: "Grocery", productCount: null }] });
    expect(out).toContain(">Grocery</span>");
    expect(out).not.toContain("·");
  });

  it("row: nothing to show = nothing drawn", () => {
    expect(html({})).toBe("");
  });

  it("full: explains the groups in words", () => {
    const out = html({ variant: "full", detail: [{ name: "Mobiles", productCount: 4 }, { name: "Electronics", productCount: 0 }], extra: [{ name: "Fashion", productCount: 1 }] });
    expect(out).toContain("Chosen when he registered");
    expect(out).toContain("He has live products in 1 of 2.");
    expect(out).toContain("Also selling (not chosen when he registered)");
    expect(out).toContain("Fashion: 1 product.");
    expect(out).toContain("Please check that this is fine.");
  });

  it("full: nothing chosen, nothing selling", () => {
    expect(html({ variant: "full" })).toContain("The seller has not said what he sells.");
    expect(html({ variant: "full", detail: [{ name: "Mobiles", productCount: 0 }] })).toContain("He has no live products in these yet.");
  });
});

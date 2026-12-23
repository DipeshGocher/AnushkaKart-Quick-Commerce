import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TrustBadgesManager, { TRUST_BADGE_PRESETS, TRUST_BADGE_ICON_OPTIONS, headingOfSymbol } from "../../modules/admin/components/categories/TrustBadgesManager";

const html = (value) => renderToStaticMarkup(<TrustBadgesManager value={value} onChange={() => {}} />);

describe("admin: promise badges are a symbol only", () => {
  it("there is no Heading box and no 'Small text' box, only the Symbol dropdown", () => {
    const out = html([{ icon: "return", title: "7-Day Return" }]);
    expect(out).toContain("Symbol");
    expect(out).not.toContain("Heading *");
    expect(out).not.toMatch(/Small text/i);
    expect(out.match(/<input type="text"/g)).toBeNull();
  });

  it("the name of the symbol is the heading, in the card and in the preview", () => {
    const out = html([{ icon: "cod", title: "my own text", subtitle: "PAY AT DOORSTEP" }]);
    expect(out).toContain(headingOfSymbol("cod"));
    expect(out).not.toContain("my own text");
    expect(out).not.toContain("PAY AT DOORSTEP");
  });

  it("every symbol has a heading", () => {
    for (const o of TRUST_BADGE_ICON_OPTIONS) expect(headingOfSymbol(o.value).length).toBeGreaterThan(0);
  });

  it("the quick-fill sets carry three symbols each", () => {
    expect(TRUST_BADGE_PRESETS.map((p) => p.name)).toEqual(["Grocery", "Electronics", "Medicine", "Fashion"]);
    for (const preset of TRUST_BADGE_PRESETS) {
      expect(preset.badges).toHaveLength(3);
      for (const badge of preset.badges) {
        expect(Object.keys(badge)).toEqual(["icon"]);
        expect(headingOfSymbol(badge.icon)).not.toBe("");
      }
    }
  });

  it("the return symbol gets the little arrow like on the product page", () => {
    const out = html([{ icon: "return" }, { icon: "cod" }]);
    expect(out.match(/lucide-chevron-right/g)).toHaveLength(1);
  });
});

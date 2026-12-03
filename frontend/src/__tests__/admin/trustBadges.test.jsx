import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TrustBadgesManager, { TRUST_BADGE_PRESETS } from "../../modules/admin/components/categories/TrustBadgesManager";

const html = (value) => renderToStaticMarkup(<TrustBadgesManager value={value} onChange={() => {}} />);

describe("admin: promise badges are a symbol and a heading only", () => {
  it("there is no 'Small text' box any more, only Symbol and Heading", () => {
    const out = html([{ icon: "return", title: "7-Day Return" }]);
    expect(out).not.toMatch(/Small text/i);
    expect(out).not.toContain("Pay at doorstep");
    expect(out).toContain("Symbol");
    expect(out).toContain("Heading *");
    // one text box per badge (the heading)
    expect(out.match(/<input type="text"/g)).toHaveLength(1);
  });

  it("a badge saved earlier WITH a small text shows only its heading, in the form and in the preview", () => {
    const out = html([{ icon: "cod", title: "Cash on Delivery", subtitle: "PAY AT DOORSTEP" }]);
    expect(out).toContain("Cash on Delivery");
    expect(out).not.toContain("PAY AT DOORSTEP");
    expect(out).not.toContain("Pay at doorstep");
  });

  it("the quick-fill sets carry headings only", () => {
    expect(TRUST_BADGE_PRESETS.map((p) => p.name)).toEqual(["Grocery", "Electronics", "Medicine", "Fashion"]);
    for (const preset of TRUST_BADGE_PRESETS) {
      expect(preset.badges).toHaveLength(3);
      for (const badge of preset.badges) {
        expect(Object.keys(badge).sort()).toEqual(["icon", "title"]);
        expect(badge.title.length).toBeGreaterThan(0);
      }
    }
  });

  it("the preview shows the heading, and a heading with 'return' gets the little arrow like on the product page", () => {
    const out = html([{ icon: "return", title: "Doorstep Return" }, { icon: "cod", title: "Cash on Delivery" }]);
    expect(out).toContain("Doorstep Return");
    expect(out).toContain("lucide-chevron-right");
    expect(out.match(/lucide-chevron-right/g)).toHaveLength(1);
  });
});

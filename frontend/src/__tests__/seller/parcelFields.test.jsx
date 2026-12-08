import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ParcelSizeFields from "../../shared/components/ParcelSizeFields";
import { PACKING_PRESETS } from "../../shared/utils/parcel";

const html = (formData) => renderToStaticMarkup(<ParcelSizeFields formData={formData} setFormData={() => {}} />);
const empty = { weight: "", length: "", breadth: "", height: "" };

describe("parcel form (what the seller sees)", () => {
  it("empty form: ready sizes, the four boxes, the how-to; no preview yet, and no long text", () => {
    const out = html(empty);
    // the ready sizes are ONE themed dropdown now (not a row of buttons); nothing chosen yet
    expect(out).toContain('data-testid="parcel-preset-select"');
    expect(out).toContain(">Select your packing</span>");
    expect(PACKING_PRESETS.length).toBeGreaterThan(0);
    for (const t of ["parcel-weight", "parcel-unit", "parcel-length", "parcel-breadth", "parcel-height"]) {
      expect(out).toContain(`data-testid="${t}"`);
    }
    expect(out).not.toContain('data-testid="parcel-penalty-note"'); // the long warning lines are gone
    expect(out).toContain("Parcel weight and size");
    expect(out).toContain('data-testid="parcel-preview-empty"');
    expect(out).not.toContain('data-testid="parcel-preview"');
    expect(out).not.toContain('data-testid="parcel-advice"');
    expect(out).toContain('data-testid="parcel-howto"');
    expect(out).toContain('data-testid="parcel-diagram"');
    expect(out).toContain("How to measure?");
  });

  it("sides are asked in cm at first, with the cm / inch switch (cm pressed)", () => {
    const out = html(empty);
    expect(out).toMatch(/Length[^<]*- cm \*/);
    expect(out).toMatch(/data-testid="parcel-side-unit-cm"[^>]*>cm</);
    expect(out).toMatch(/aria-pressed="true"[^>]*data-testid="parcel-side-unit-cm"|data-testid="parcel-side-unit-cm"[^>]*aria-pressed="true"/);
    expect(out).toMatch(/data-testid="parcel-side-unit-inch"/);
    expect(out).not.toContain("parcel-length-inch");
  });

  it("a filled box: the preview tells how many kg the courier will count", () => {
    const out = html({ weight: "1.5 kg", length: 20, breadth: 15, height: 10 });
    expect(out).toContain('data-testid="parcel-preview"');
    expect(out).toContain("Real weight 1.5 kg");
    expect(out).toContain("Box weight 0.6 kg");
    expect(out).toMatch(/data-testid="parcel-billable"[^>]*>Courier will count: <b>1\.5 kg<\/b>/);
    expect(out).not.toContain("the box is big");
  });

  it("a big light box: counted by size, and the tip says it", () => {
    const out = html({ weight: "200 g", length: 50, breadth: 40, height: 30 });
    expect(out).toMatch(/Courier will count: <b>12 kg<\/b>/);
    expect(out).toContain("the box is big, so the box weight is used");
    expect(out).toContain('data-level="tip"');
    expect(out).toContain("Chhote box me pack karoge to delivery sasti padegi");
  });

  it("the ready size that matches the numbers is shown as chosen; no other one is", () => {
    const small = PACKING_PRESETS.find((p) => p.id === "small");
    const out = html({ weight: "300 g", length: small.length, breadth: small.breadth, height: small.height });
    expect(out).toMatch(/data-testid="parcel-preset-select"[^>]*data-value="small"|data-value="small"[^>]*data-testid="parcel-preset-select"/);
    expect(out).toContain(`>${small.label}</span>`);
  });

  it("own numbers that match no ready size: the dropdown says 'Your own size'", () => {
    const out = html({ weight: "300 g", length: 21, breadth: 11, height: 7 });
    expect(out).toContain(">Your own size</span>");
    expect(out).toMatch(/data-value=""/);
  });

  it("a weight that looks like a mistake (45 kg) shows a warning with the question", () => {
    const out = html({ weight: "45 kg", length: 20, breadth: 15, height: 10 });
    expect(out).toContain('data-level="warn"');
    expect(out).toContain("Weight 45 kg hai");
    expect(out).toContain("g ki jagah kg");
  });

  it("a side over 100 cm shows a warning that names the side", () => {
    const out = html({ weight: "2 kg", length: 20, breadth: 130, height: 10 });
    expect(out).toContain('data-level="warn"');
    expect(out).toContain("Width 130 cm hai");
  });

  it("a saved product opens with its own values (kg stays kg, cm stays cm)", () => {
    const out = html({ weight: "1.5 kg", length: 30.5, breadth: 20, height: 2.5 });
    expect(out).toMatch(/data-testid="parcel-weight"[^>]*value="1.5"|value="1.5"[^>]*data-testid="parcel-weight"/);
    expect(out).toMatch(/data-testid="parcel-unit"[^>]*data-value="kg"|data-value="kg"[^>]*data-testid="parcel-unit"/);
    expect(out).toMatch(/value="30.5"/);
  });
});

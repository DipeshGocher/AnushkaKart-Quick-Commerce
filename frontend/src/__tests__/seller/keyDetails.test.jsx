import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AppWindow,
  BatteryFull,
  Camera,
  CircleDot,
  Cpu,
  HardDrive,
  MemoryStick,
  Palette,
  ScanFace,
  ShieldCheck,
  Signal,
  Smartphone,
  Tag,
  Weight,
} from "lucide-react";
import { orderMobileSpecs } from "../../shared/utils/productTemplates";
import { iconForSpec } from "../../shared/utils/specIcons";
import MobileDetailsForm from "../../shared/components/MobileDetailsForm";

describe("more key details (the seller adds her own)", () => {
  const render = (specifications) =>
    renderToStaticMarkup(<MobileDetailsForm formData={{ specifications, conditionType: "new" }} setFormData={() => {}} />);

  it("shows an Add key detail button after the fixed boxes", () => {
    const out = render([]);
    expect(out).toContain('data-testid="extra-spec-add"');
    expect(out.indexOf("spec-Warranty")).toBeLessThan(out.indexOf("extra-spec-add"));
    expect(out).not.toContain('data-testid="extra-spec-0"');
  });

  it("shows one row for every detail that is not a fixed box, with its name and value", () => {
    const out = render([
      { key: "Display", value: "6.1 inch" },
      { key: "Fingerprint", value: "In-display" },
      { key: "Weight", value: "190 g" },
    ]);
    expect(out).toContain('data-testid="extra-spec-0"');
    expect(out).toContain('data-testid="extra-spec-1"');
    expect(out).not.toContain('data-testid="extra-spec-2"');
    expect(out).toContain('value="Fingerprint"');
    expect(out).toContain('value="In-display"');
    expect(out).toContain('value="190 g"');
  });

  it("a second detail with a fixed name is an extra row, the first one stays in its box", () => {
    const out = render([
      { key: "Camera", value: "50 MP" },
      { key: "Camera", value: "second" },
    ]);
    expect(out).toContain('data-testid="extra-spec-0"');
    expect(out).not.toContain('data-testid="extra-spec-1"');
    expect(out).toContain('value="50 MP"');
  });

  it("fixed details come first, the seller's own details after them, nothing is lost", () => {
    const specs = [
      { key: "Fingerprint", value: "Yes" },
      { key: "Battery", value: "5000" },
      { key: "Display", value: "6" },
    ];
    expect(orderMobileSpecs(specs).map((s) => s.key)).toEqual(["Display", "Battery", "Fingerprint"]);
    expect(orderMobileSpecs([])).toEqual([]);
    expect(orderMobileSpecs(null)).toEqual([]);
    expect(specs).toHaveLength(3); // the list was not changed in place
  });
});

describe("a picture for every key detail", () => {
  it("picks the picture from the name of the detail", () => {
    expect(iconForSpec("Camera")).toBe(Camera);
    expect(iconForSpec("Front Camera")).toBe(ScanFace);
    expect(iconForSpec("Battery")).toBe(BatteryFull);
    expect(iconForSpec("Processor")).toBe(Cpu);
    expect(iconForSpec("RAM")).toBe(MemoryStick);
    expect(iconForSpec("Internal Storage")).toBe(HardDrive);
    expect(iconForSpec("Display")).toBe(Smartphone);
    expect(iconForSpec("Network")).toBe(Signal);
    expect(iconForSpec("Operating System")).toBe(AppWindow);
    expect(iconForSpec("Warranty")).toBe(ShieldCheck);
    expect(iconForSpec("Brand")).toBe(Tag);
    expect(iconForSpec("Weight")).toBe(Weight);
    expect(iconForSpec("Colour")).toBe(Palette);
  });

  it("does not mind capital letters, and an unknown detail gets a neutral picture", () => {
    expect(iconForSpec("  BATTERY  ")).toBe(BatteryFull);
    expect(iconForSpec("Fingerprint sensor")).toBe(CircleDot);
    expect(iconForSpec("")).toBe(CircleDot);
    expect(iconForSpec(undefined)).toBe(CircleDot);
  });
});

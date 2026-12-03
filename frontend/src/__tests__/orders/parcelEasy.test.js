import {
  PACKING_PRESETS,
  PARCEL_LIMITS,
  cmToInch,
  confirmParcelNumbers,
  fmtKg,
  inchToCm,
  matchPreset,
  parcelAdvice,
  parcelConfirmQuestion,
  parcelSummary,
  validateParcel,
} from "../../shared/utils/parcel.js";

describe("easy parcel form: ready packing sizes", () => {
  it("every ready size is a real box the courier accepts, with its own name", () => {
    const ids = PACKING_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PACKING_PRESETS) {
      expect(p.label).toBeTruthy();
      for (const k of ["length", "breadth", "height"]) {
        expect(p[k]).toBeGreaterThanOrEqual(1);
        expect(p[k]).toBeLessThanOrEqual(PARCEL_LIMITS.warnSideCm);
      }
    }
  });

  it("matchPreset finds the packing only when all three sides are exactly its sizes", () => {
    const small = PACKING_PRESETS.find((p) => p.id === "small");
    expect(matchPreset({ length: small.length, breadth: small.breadth, height: small.height })?.id).toBe("small");
    expect(matchPreset({ length: String(small.length), breadth: String(small.breadth), height: String(small.height) })?.id).toBe("small");
    expect(matchPreset({ length: small.length, breadth: small.breadth, height: small.height + 1 })).toBeNull();
    expect(matchPreset({ length: "", breadth: "", height: "" })).toBeNull();
    expect(matchPreset({})).toBeNull();
  });

  it("a ready size passes the same check the form uses on save", () => {
    for (const p of PACKING_PRESETS) {
      expect(validateParcel({ weight: "500 g", length: p.length, breadth: p.breadth, height: p.height })).toBeNull();
    }
  });
});

describe("easy parcel form: inch <-> cm (the database always keeps cm)", () => {
  it("inch to cm is rounded UP to one decimal: a parcel is never declared smaller than it is", () => {
    expect(inchToCm(12)).toBe(30.5); // 30.48
    expect(inchToCm("10")).toBe(25.4); // exact, must not jump to 25.5
    expect(inchToCm(1)).toBe(2.6); // 2.54
    expect(inchToCm(3)).toBe(7.7); // 7.62
    expect(inchToCm(0)).toBe(0);
    expect(Number.isNaN(inchToCm("abc"))).toBe(true);
  });

  it("cm to inch is for showing only, one decimal", () => {
    expect(cmToInch(25.4)).toBe(10);
    expect(cmToInch(15)).toBe(5.9);
    expect(cmToInch(30.5)).toBe(12);
    expect(Number.isNaN(cmToInch(undefined))).toBe(true);
  });

  it("what is typed in inch never saves smaller than typed", () => {
    for (const inch of [1, 2.5, 4, 6.3, 8, 10, 12, 15.75, 20, 30]) {
      expect(inchToCm(inch)).toBeGreaterThanOrEqual(inch * 2.54 - 1e-9);
      expect(inchToCm(inch)).toBeLessThan(inch * 2.54 + 0.1);
    }
  });
});

describe("easy parcel form: how much will the courier count", () => {
  const f = (weight, length, breadth, height) => ({ weight, length, breadth, height });

  it("nothing yet when any of the four is missing", () => {
    expect(parcelSummary(f("", 10, 10, 10))).toBeNull();
    expect(parcelSummary(f("500 g", "", 10, 10))).toBeNull();
    expect(parcelSummary(f("500 g", 10, 0, 10))).toBeNull();
    expect(parcelSummary(f("500 g", 10, 10, undefined))).toBeNull();
    expect(parcelSummary({})).toBeNull();
  });

  it("small light parcel: at least 0.5 kg", () => {
    const s = parcelSummary(f("120 g", 10, 10, 5));
    expect(s.billableKg).toBe(0.5);
    expect(s.volumetricHeavier).toBe(false);
  });

  it("real weight wins when it is more than the box", () => {
    const s = parcelSummary(f("2.2 kg", 20, 15, 10)); // 3000/5000 = 0.6
    expect(s.actualKg).toBe(2.2);
    expect(s.volumetricKg).toBeCloseTo(0.6, 5);
    expect(s.billableKg).toBe(2.5); // 0.5 kg slabs
  });

  it("a big light box is counted by size", () => {
    const s = parcelSummary(f("300 g", 50, 40, 30)); // 60000/5000 = 12
    expect(s.volumetricKg).toBe(12);
    expect(s.billableKg).toBe(12);
    expect(s.volumetricHeavier).toBe(true);
  });

  it("sides are rounded up and kept between 5 and 100 cm, the same as the booking", () => {
    // 30.4 x 20.2 x 5.1 -> 31 x 21 x 6 = 3906 / 5000 = 0.78
    expect(parcelSummary(f("100 g", 30.4, 20.2, 5.1)).volumetricKg).toBeCloseTo(0.7812, 4);
    // 1 cm sides are lifted to 5 cm: 5 x 5 x 5 = 125 / 5000
    expect(parcelSummary(f("100 g", 1, 1, 1)).volumetricKg).toBeCloseTo(0.025, 5);
    // 150 cm is cut to 100 cm: 100 x 10 x 10 = 10000 / 5000 = 2 kg (not 3 kg)
    expect(parcelSummary(f("1 kg", 150, 10, 10)).volumetricKg).toBe(2);
  });

  it("fmtKg is short and clean", () => {
    expect(fmtKg(0.25)).toBe("0.25");
    expect(fmtKg(1.5)).toBe("1.5");
    expect(fmtKg(12)).toBe("12");
    expect(fmtKg(0.1 + 0.2)).toBe("0.3");
  });
});

describe("easy parcel form: notes and guards", () => {
  const f = (weight, length, breadth, height) => ({ weight, length, breadth, height });

  it("a normal parcel has nothing to warn about", () => {
    expect(parcelAdvice(f("500 g", 20, 15, 10))).toEqual([]);
    expect(parcelConfirmQuestion(f("500 g", 20, 15, 10))).toBeNull();
  });

  it("weight over 30 kg asks if the unit is right (g or kg)", () => {
    expect(parcelConfirmQuestion(f("31 kg", 20, 15, 10))).toMatch(/31 kg/);
    expect(parcelConfirmQuestion(f("31 kg", 20, 15, 10))).toMatch(/g ki jagah kg/);
    expect(parcelConfirmQuestion(f("30 kg", 20, 15, 10))).toBeNull(); // 30 is allowed without a question
    expect(parcelAdvice(f("45 kg", 20, 15, 10)).some((a) => a.level === "warn" && /45 kg/.test(a.text))).toBe(true);
  });

  it("the same number in grams is fine (50000 g = 50 kg is also asked)", () => {
    expect(parcelConfirmQuestion(f("50000 g", 20, 15, 10))).toMatch(/50 kg/);
    expect(parcelConfirmQuestion(f("5000 g", 20, 15, 10))).toBeNull();
  });

  it("a side over 100 cm is asked about, and named", () => {
    expect(parcelConfirmQuestion(f("2 kg", 120, 15, 10))).toMatch(/^Length 120 cm/);
    expect(parcelConfirmQuestion(f("2 kg", 20, 101, 10))).toMatch(/^Width 101 cm/);
    expect(parcelConfirmQuestion(f("2 kg", 20, 15, 150))).toMatch(/^Height 150 cm/);
    expect(parcelConfirmQuestion(f("2 kg", 20, 15, 100))).toBeNull(); // exactly 100 is fine
  });

  it("a big box for a light product gets a tip (cheaper delivery in a smaller box)", () => {
    const tip = parcelAdvice(f("200 g", 50, 40, 30)).find((a) => a.level === "tip");
    expect(tip.text).toMatch(/12 kg/);
    expect(tip.text).toMatch(/0.2 kg/);
    // a small difference is not worth a tip
    expect(parcelAdvice(f("500 g", 20, 15, 12)).some((a) => a.level === "tip")).toBe(false);
  });

  it("nothing typed yet = no notes, no question", () => {
    expect(parcelAdvice({})).toEqual([]);
    expect(parcelConfirmQuestion({})).toBeNull();
  });

  it("confirmParcelNumbers: no question = go on without asking; yes goes on, no stays", () => {
    const never = () => {
      throw new Error("must not ask");
    };
    expect(confirmParcelNumbers(f("500 g", 20, 15, 10), never)).toBe(true);
    expect(confirmParcelNumbers(f("40 kg", 20, 15, 10), () => true)).toBe(true);
    expect(confirmParcelNumbers(f("40 kg", 20, 15, 10), () => false)).toBe(false);
  });
});

describe("easy parcel form: hard limits (the server has the same ones)", () => {
  const ok = { weight: "500 g", length: 20, breadth: 15, height: 5 };
  it("more than 100 kg or 200 cm is a typing mistake", () => {
    expect(validateParcel({ ...ok, weight: "100 kg" })).toBeNull();
    expect(validateParcel({ ...ok, weight: "100.5 kg" })).toMatch(/more than 100 kg/);
    expect(validateParcel({ ...ok, weight: "500000 g" })).toMatch(/more than 100 kg/);
    expect(validateParcel({ ...ok, length: 200 })).toBeNull();
    expect(validateParcel({ ...ok, length: 201 })).toMatch(/length looks wrong \(more than 200 cm\)/i);
    expect(validateParcel({ ...ok, breadth: 250 })).toMatch(/width looks wrong/i);
    expect(validateParcel({ ...ok, height: 999 })).toMatch(/height looks wrong/i);
  });
  it("the limits match the server (backend PARCEL_LIMITS: 100 kg, 200 cm)", () => {
    expect([PARCEL_LIMITS.maxWeightKg, PARCEL_LIMITS.maxSideCm]).toEqual([100, 200]);
  });
});

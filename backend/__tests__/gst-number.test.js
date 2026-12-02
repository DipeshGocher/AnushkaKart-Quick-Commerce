import { describe, expect, test } from "@jest/globals";
import { checkGstNumber, gstCheckChar, normalizeGstNumber } from "../app/utils/gst.js";

describe("GST number check", () => {
  test("real GST numbers are accepted (check character matches)", () => {
    for (const g of ["27AAPFU0939F1ZV", "29AAGCB7383J1Z4"]) expect(checkGstNumber(g)).toEqual({ ok: true, value: g });
  });

  test("small letters and spaces are cleaned", () => {
    expect(normalizeGstNumber(" 27aapfu 0939f1zv ")).toBe("27AAPFU0939F1ZV");
    expect(checkGstNumber("27aapfu0939f1zv")).toEqual({ ok: true, value: "27AAPFU0939F1ZV" });
  });

  test("empty is 'mandatory'", () => {
    for (const v of [undefined, null, "", "   "]) expect(checkGstNumber(v)).toEqual({ ok: false, message: "GST number is mandatory. Please fill it." });
  });

  test("wrong length or shape", () => {
    for (const v of ["27AAPFU0939F1Z", "27AAPFU0939F1ZVV", "ABCDEFGHIJKLMNO", "27AAPFU0939F1AV", "2AAAPFU0939F1ZV", "27AAPFU09391FZV"]) {
      const r = checkGstNumber(v);
      expect(r.ok).toBe(false);
      expect(r.message).toMatch(/15 characters/);
    }
  });

  test("any single changed character is caught by the check character", () => {
    const good = "27AAPFU0939F1ZV";
    const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    let caught = 0;
    let tried = 0;
    for (let i = 0; i < 14; i += 1) {
      for (const c of chars) {
        if (c === good[i]) continue;
        const candidate = good.slice(0, i) + c + good.slice(i + 1);
        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(candidate)) continue; // only shapes that pass the first rule
        tried += 1;
        if (!checkGstNumber(candidate).ok) caught += 1;
      }
    }
    expect(tried).toBeGreaterThan(100);
    expect(caught).toBe(tried);
  });

  test("gstCheckChar of non letters/digits is null", () => {
    expect(gstCheckChar("27AAPFU0939F1!")).toBeNull();
  });
});

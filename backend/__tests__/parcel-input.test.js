import { describe, expect, test } from "@jest/globals";
import { PARCEL_LIMITS, checkParcelInput } from "../app/utils/parcelCheck.js";
import { draftSavedMessage, publishBlockReasons } from "../app/services/product/productRules.js";

describe("parcel input (what a client sends for weight / length / breadth / height)", () => {
  test("the limits (a typing mistake, not a real parcel)", () => {
    expect(PARCEL_LIMITS).toEqual({ maxWeightKg: 100, maxSideCm: 200 });
  });

  test("empty or not sent is not an error here (the product then waits as a draft)", () => {
    expect(checkParcelInput({})).toBeNull();
    expect(checkParcelInput({ weight: "", length: "", breadth: undefined, height: null })).toBeNull();
  });

  test("good values", () => {
    expect(checkParcelInput({ weight: "500 g", length: "30.5", breadth: 20, height: "2.5" })).toBeNull();
    expect(checkParcelInput({ weight: "1.5 KG" })).toBeNull();
    expect(checkParcelInput({ weight: "100 kg", length: 200, breadth: 200, height: 200 })).toBeNull();
  });

  test.each([
    [{ weight: "abc" }, "Weight must be written like 500 g or 1.5 kg."],
    [{ weight: "500" }, "Weight must be written like 500 g or 1.5 kg."],
    [{ weight: "500 gram pack" }, "Weight must be written like 500 g or 1.5 kg."],
    [{ weight: "0 g" }, "Weight must be more than 0."],
    [{ weight: "100.1 kg" }, "Weight looks wrong (more than 100 kg). Please check the unit (g or kg)."],
    [{ weight: "500000 g" }, "Weight looks wrong (more than 100 kg). Please check the unit (g or kg)."],
    [{ length: "0" }, "Length must be more than 0 cm."],
    [{ breadth: "-1" }, "Width must be more than 0 cm."],
    [{ height: "x" }, "Height must be more than 0 cm."],
    [{ length: "200.5" }, "Length looks wrong (more than 200 cm). Please check it."],
  ])("refused %j", (data, message) => {
    expect(checkParcelInput(data)).toBe(message);
  });
});

describe("who may go public: photo and parcel size", () => {
  const complete = { mainImage: "https://a/b.jpg", weight: "500 g", length: 10, breadth: 10, height: 10 };
  const noPhoto = { weight: "500 g", length: 10, breadth: 10, height: 10 };
  const noParcel = { mainImage: "https://a/b.jpg" };

  test("a complete product is never blocked; a draft status is never blocked", () => {
    expect(publishBlockReasons({ after: complete, afterStatus: "active", before: null })).toEqual([]);
    expect(publishBlockReasons({ after: {}, afterStatus: "inactive", before: null })).toEqual([]);
  });
  test("a draft going public is told everything that is missing", () => {
    expect(publishBlockReasons({ after: noPhoto, afterStatus: "active", before: { status: "inactive" } })).toEqual(["photo"]);
    expect(publishBlockReasons({ after: noParcel, afterStatus: "active", before: { status: "inactive" } })).toEqual(["parcel"]);
    expect(publishBlockReasons({ after: {}, afterStatus: "active", before: { status: "inactive" } })).toEqual(["photo", "parcel"]);
  });
  test("a live product keeps what it was already missing, but cannot LOSE something it had", () => {
    expect(publishBlockReasons({ after: noParcel, afterStatus: "active", before: { status: "active", ...noParcel } })).toEqual([]); // old product, never had a parcel size
    expect(publishBlockReasons({ after: noParcel, afterStatus: "active", before: { status: "active", ...complete } })).toEqual(["parcel"]);
    expect(publishBlockReasons({ after: noPhoto, afterStatus: "active", before: { status: "active", ...complete } })).toEqual(["photo"]);
    // live without a photo (old product) that now also loses its parcel size: only the NEW loss is stopped
    expect(publishBlockReasons({ after: {}, afterStatus: "active", before: { status: "active", ...noPhoto } })).toEqual(["parcel"]);
  });
});

describe("the message when a new product is saved as a draft", () => {
  test("photo / parcel / both / upload broke", () => {
    expect(draftSavedMessage(["photo"])).toMatch(/^Saved as a draft because it has no photo\./);
    expect(draftSavedMessage(["parcel"])).toMatch(/^Saved as a draft because the parcel weight and box size are missing\./);
    expect(draftSavedMessage(["photo", "parcel"])).toMatch(/no photo and no parcel weight \/ box size/);
    expect(draftSavedMessage(["photo"], { uploadFailed: true })).toMatch(/photo could not be uploaded/);
  });
});

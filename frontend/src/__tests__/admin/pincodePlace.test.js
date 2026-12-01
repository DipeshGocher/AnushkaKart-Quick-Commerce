import { extractPincodeFields, findExistingPincode } from "../../modules/admin/utils/pincodePlace.js";

const comp = (long_name, ...types) => ({ long_name, short_name: long_name, types });

describe("extractPincodeFields (Google place -> pincode form)", () => {
  it("fills pincode, area, city and state from a full Google result", () => {
    const r = extractPincodeFields(
      {
        formatted_address: "Main Market, Mauranipur, Uttar Pradesh 284204, India",
        address_components: [
          comp("Main Market", "sublocality_level_1", "sublocality", "political"),
          comp("Mauranipur", "locality", "political"),
          comp("Jhansi", "administrative_area_level_2", "political"),
          comp("Uttar Pradesh", "administrative_area_level_1", "political"),
          comp("284204", "postal_code"),
        ],
      },
      { mainText: "Mauranipur market" },
    );
    expect(r).toMatchObject({
      pincode: "284204",
      pincodeFound: true,
      areaName: "Main Market",
      city: "Mauranipur",
      state: "Uttar Pradesh",
    });
  });

  it("falls back to the district when Google gives no locality", () => {
    const r = extractPincodeFields({
      address_components: [comp("Jhansi", "administrative_area_level_2"), comp("Uttar Pradesh", "administrative_area_level_1"), comp("284205", "postal_code")],
    });
    expect(r.city).toBe("Jhansi");
  });

  it("reads the pincode from the address text when it is missing from the components", () => {
    const r = extractPincodeFields({
      formatted_address: "Ranipur Road, Mauranipur 284205, India",
      address_components: [comp("Mauranipur", "locality"), comp("Uttar Pradesh", "administrative_area_level_1")],
    });
    expect(r.pincode).toBe("284205");
    expect(r.pincodeFound).toBe(true);
  });

  it("returns an empty pincode (never a guess) when Google has none, so the admin types it", () => {
    const r = extractPincodeFields(
      { formatted_address: "Some Village, Uttar Pradesh, India", address_components: [comp("Some Village", "locality"), comp("Uttar Pradesh", "administrative_area_level_1")] },
      { mainText: "Some Village", description: "Some Village, Uttar Pradesh, India" },
    );
    expect(r.pincode).toBe("");
    expect(r.pincodeFound).toBe(false);
    expect(r.city).toBe("Some Village");
    expect(r.areaName).toBe("Some Village"); // main text is the last resort for the area
  });

  it("rejects a postal code that is not 6 digits", () => {
    const r = extractPincodeFields({ address_components: [comp("2842", "postal_code")] });
    expect(r.pincodeFound).toBe(false);
  });

  it("copes with an empty result", () => {
    expect(extractPincodeFields(null)).toMatchObject({ pincode: "", city: "", state: "", pincodeFound: false });
  });
});

describe("findExistingPincode", () => {
  const list = [
    { _id: "a", pincode: "284204" },
    { _id: "b", pincode: "284205" },
  ];
  it("finds a pincode that is already on the list", () => {
    expect(findExistingPincode(list, "284204")._id).toBe("a");
    expect(findExistingPincode(list, " 284205 ")._id).toBe("b");
  });
  it("ignores the row being edited", () => {
    expect(findExistingPincode(list, "284204", "a")).toBeNull();
  });
  it("returns null for a new or empty pincode", () => {
    expect(findExistingPincode(list, "284999")).toBeNull();
    expect(findExistingPincode(list, "")).toBeNull();
  });
});

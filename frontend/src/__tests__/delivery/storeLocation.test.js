import {
  describeStore,
  storeAddressText,
  storeCoords,
  storeDisplayName,
  storeNavigationUrl,
} from "../../modules/delivery/utils/storeLocation.js";

const full = {
  shopName: "Anushka Store",
  name: "Seller",
  phone: "8209224481",
  address: "12 MG Road",
  locality: "Palasia",
  city: "Indore",
  state: "Madhya Pradesh",
  pincode: "452001",
  location: { type: "Point", coordinates: [75.87, 22.71] },
};

describe("storeCoords", () => {
  it("turns GeoJSON [lng, lat] into { lat, lng }", () => {
    expect(storeCoords(full)).toEqual({ lat: 22.71, lng: 75.87 });
  });
  it("treats the unset default [0, 0] as no location (never send a rider to the sea)", () => {
    expect(storeCoords({ location: { coordinates: [0, 0] } })).toBeNull();
  });
  it("rejects missing, short, non-numeric and out-of-range coordinates", () => {
    expect(storeCoords(null)).toBeNull();
    expect(storeCoords({})).toBeNull();
    expect(storeCoords({ location: { coordinates: [75.87] } })).toBeNull();
    expect(storeCoords({ location: { coordinates: ["x", "y"] } })).toBeNull();
    expect(storeCoords({ location: { coordinates: [200, 100] } })).toBeNull();
  });
});

describe("storeAddressText", () => {
  it("joins every part the seller filled in", () => {
    expect(storeAddressText(full)).toBe("12 MG Road, Palasia, Indore, Madhya Pradesh 452001");
  });
  it("works with only some parts", () => {
    expect(storeAddressText({ city: "Indore", pincode: "452001" })).toBe("Indore 452001");
    expect(storeAddressText({ pincode: "452001" })).toBe("452001");
  });
  it("does not repeat a part that is already inside the street address", () => {
    expect(storeAddressText({ address: "12 MG Road, Indore 452001", city: "Indore", pincode: "452001" })).toBe(
      "12 MG Road, Indore 452001",
    );
  });
  it("is empty when there is nothing", () => {
    expect(storeAddressText({})).toBe("");
    expect(storeAddressText(null)).toBe("");
    expect(storeAddressText({ address: "   " })).toBe("");
  });
});

describe("storeDisplayName", () => {
  it("prefers the shop name, then the owner name, then 'Store'", () => {
    expect(storeDisplayName(full)).toBe("Anushka Store");
    expect(storeDisplayName({ name: "Seller" })).toBe("Seller");
    expect(storeDisplayName({})).toBe("Store");
    expect(storeDisplayName("507f1f77bcf86cd799439011")).toBe("Store"); // an un-populated id
  });
});

describe("storeNavigationUrl", () => {
  it("uses the exact pin when the store has one", () => {
    expect(storeNavigationUrl(full)).toBe("https://www.google.com/maps/dir/?api=1&destination=22.71,75.87");
  });
  it("falls back to a Google Maps search of the name and address when there is no pin", () => {
    const url = storeNavigationUrl({ ...full, location: { coordinates: [0, 0] } });
    expect(url.startsWith("https://www.google.com/maps/search/?api=1&query=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("Anushka Store, 12 MG Road, Palasia, Indore");
  });
  it("is null when the store has neither a pin nor an address", () => {
    expect(storeNavigationUrl({ shopName: "X", location: { coordinates: [0, 0] } })).toBeNull();
    expect(storeNavigationUrl(undefined)).toBeNull();
  });
});

describe("describeStore (what the pickup card shows)", () => {
  it("a complete store can be navigated to", () => {
    expect(describeStore(full)).toMatchObject({ name: "Anushka Store", canNavigate: true, pinnedOnly: false, phone: "8209224481" });
  });
  it("pinned on the map but no written address", () => {
    expect(describeStore({ shopName: "S", location: { coordinates: [75.87, 22.71] } })).toMatchObject({
      address: "",
      canNavigate: true,
      pinnedOnly: true,
    });
  });
  it("address but no pin: still navigable through a search", () => {
    expect(describeStore({ shopName: "S", address: "12 MG Road", location: { coordinates: [0, 0] } })).toMatchObject({
      canNavigate: true,
      pinnedOnly: false,
    });
  });
  it("neither address nor pin: the card must tell the rider to call the store", () => {
    expect(describeStore({ shopName: "S", phone: "9999999999", location: { coordinates: [0, 0] } })).toMatchObject({
      canNavigate: false,
      phone: "9999999999",
    });
  });
});

import { pickerStates } from "../../shared/utils/variantMatrix";

const axes = [
  { name: "RAM", values: ["4 GB", "6 GB"], hasImages: false },
  { name: "Storage", values: ["64 GB", "128 GB", "256 GB"], hasImages: false },
  { name: "Color", values: ["Black", "Red"], hasImages: true },
];
const v = (RAM, Storage, Color, stock = 5) => ({ options: { RAM, Storage, Color }, stock });
const product = {
  variantOptions: axes,
  variants: [v("4 GB", "64 GB", "Black"), v("6 GB", "128 GB", "Black"), v("6 GB", "256 GB", "Red"), v("4 GB", "128 GB", "Red", 0)],
};
const sel = { RAM: "6 GB", Storage: "128 GB", Color: "Black" };
const stateOf = (axis, value) => pickerStates(product, axis, sel).find((s) => s.value === value);

describe("customer variant chips: selected / available / not available", () => {
  it("the chosen value is selected", () => {
    expect(stateOf("RAM", "6 GB").selected).toBe(true);
    expect(stateOf("Storage", "128 GB").selected).toBe(true);
  });

  it("with 6 GB chosen: 64 GB (never sold with 6 GB) is not available", () => {
    expect(stateOf("Storage", "64 GB").exists).toBe(false);
  });

  it("with 6 GB chosen: 256 GB stays normal even though the chosen colour (Black) has no 256 GB", () => {
    const s = stateOf("Storage", "256 GB");
    expect(s.exists).toBe(true);
    expect(s.selected).toBe(false);
  });

  it("with 128 GB chosen: RAM 4 GB and 6 GB are both sold with it, so both are normal", () => {
    expect(stateOf("RAM", "4 GB").exists).toBe(true);
    expect(stateOf("RAM", "6 GB").exists).toBe(true);
  });

  it("the colour row is judged against RAM + Storage: 6 GB / 128 GB comes in Black only", () => {
    expect(stateOf("Color", "Black").exists).toBe(true);
    expect(stateOf("Color", "Red").exists).toBe(false);
  });

  it("a pair that exists but has no stock is marked sold out, not unavailable", () => {
    const s = pickerStates(product, "RAM", { RAM: "6 GB", Storage: "128 GB", Color: "Black" }).find((x) => x.value === "4 GB");
    expect(s.exists).toBe(true);
    expect(s.inStock).toBe(false);
  });
});

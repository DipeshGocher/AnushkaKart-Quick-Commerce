import { defaultVariant, cardVariant, frontPhotoField, resolveFrontPhoto } from "../../shared/utils/variantMatrix";

const axes = [
  { name: "RAM", values: ["8 GB"], hasImages: false },
  { name: "Storage", values: ["128 GB"], hasImages: false },
  { name: "Color", values: ["Blue", "Black"], hasImages: true },
];
const opt = (color) => ({ RAM: "8 GB", Storage: "128 GB", Color: color });
const BLUE1 = "https://cdn.test/blue-1.jpg";
const BLUE2 = "https://cdn.test/blue-2.jpg";
const BLACK1 = "https://cdn.test/black-1.jpg";
const file = (n) => ({ name: n });

// Blue = rows 0 and 2 (same photos), Black = row 1
const savedRows = [
  { id: "a", options: opt("Blue"), price: 100, salePrice: 90, stock: 3, images: [BLUE1, BLUE2] },
  { id: "b", options: opt("Black"), price: 100, salePrice: 90, stock: 3, images: [BLACK1] },
];

describe("which photo is the FRONT photo (resolveFrontPhoto)", () => {
  it("no tick and no main image yet: the first photo of the first variant (what the server picks)", () => {
    expect(resolveFrontPhoto({ axes, variants: savedRows })).toEqual({ kind: "saved", url: BLUE1 });
  });

  it("the saved main image is the front photo when it is one of the variant photos", () => {
    expect(resolveFrontPhoto({ axes, variants: savedRows, mainImage: BLACK1 })).toEqual({ kind: "saved", url: BLACK1 });
  });

  it("a main image that is not a variant photo gets no tick (the server keeps it)", () => {
    expect(resolveFrontPhoto({ axes, variants: savedRows, mainImage: "https://cdn.test/other.jpg" })).toBeNull();
  });

  it("a ticked NEW photo wins over the saved main image", () => {
    const variants = [{ ...savedRows[0], images: [] }, { ...savedRows[1], images: [] }];
    const groupFiles = { Blue: [file("1"), file("2")], Black: [file("3")] };
    expect(resolveFrontPhoto({ axes, variants, groupFiles, mainImage: BLUE1, mainPhoto: { colour: "Black", n: 0 } })).toEqual({ kind: "fresh", colour: "Black", n: 0 });
  });

  it("a tick on a photo that is gone (removed, or colour renamed) falls back instead of pointing at nothing", () => {
    const variants = [{ ...savedRows[0], images: [] }];
    expect(resolveFrontPhoto({ axes, variants, groupFiles: { Blue: [file("1")] }, mainPhoto: { colour: "Blue", n: 4 } })).toEqual({ kind: "fresh", colour: "Blue", n: 0 });
    expect(resolveFrontPhoto({ axes, variants, groupFiles: {}, mainPhoto: { colour: "Blue", n: 0 } })).toBeNull();
  });

  it("no colour (photo) option: nothing to tick", () => {
    expect(resolveFrontPhoto({ axes: [{ name: "RAM", values: ["8 GB"] }], variants: savedRows })).toBeNull();
  });
});

describe("the upload name sent to the server (frontPhotoField)", () => {
  const variants = [
    { options: opt("Blue"), images: [] },   // row 0
    { options: opt("Black"), images: [] },  // row 1
    { options: opt("Blue"), images: [] },   // row 2 (same colour as row 0)
  ];
  const groupFiles = { Blue: [file("1"), file("2")], Black: [file("3"), file("4")] };

  it("the photos of a colour are uploaded on the first row of that colour", () => {
    expect(frontPhotoField({ axes, variants, groupFiles, mainPhoto: { colour: "Blue", n: 1 } })).toBe("variantImage_0_1");
    expect(frontPhotoField({ axes, variants, groupFiles, mainPhoto: { colour: "Black", n: 1 } })).toBe("variantImage_1_1");
  });

  it("empty when the front photo is a saved one (its link is sent as mainImage instead)", () => {
    expect(frontPhotoField({ axes, variants: savedRows, groupFiles: {}, mainImage: BLUE2 })).toBe("");
  });
});

describe("the card and the page open on the colour of the front photo", () => {
  const product = {
    mainImage: BLACK1,
    variantOptions: axes,
    variants: [
      { name: "8 GB / 128 GB / Blue", options: opt("Blue"), price: 100, salePrice: 90, stock: 3, images: [BLUE1] },
      { name: "8 GB / 128 GB / Black", options: opt("Black"), price: 120, salePrice: 110, stock: 3, images: [BLACK1] },
    ],
  };

  it("the variant of the front photo is the one shown (so photo, name and price belong together)", () => {
    expect(defaultVariant(product).options.Color).toBe("Black");
    expect(cardVariant(product).options.Color).toBe("Black");
  });

  it("if that colour is sold out, the first in-stock variant is shown", () => {
    const sold = { ...product, variants: [product.variants[0], { ...product.variants[1], stock: 0 }] };
    expect(defaultVariant(sold).options.Color).toBe("Blue");
  });

  it("no front photo match (or no main image): the first in-stock variant, as before", () => {
    expect(defaultVariant({ ...product, mainImage: "" }).options.Color).toBe("Blue");
    expect(defaultVariant({ ...product, mainImage: "https://cdn.test/x.jpg" }).options.Color).toBe("Blue");
  });
});

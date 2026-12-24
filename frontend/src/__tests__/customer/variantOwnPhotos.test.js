import { ownVariantPhotos, variantPhotos, variantPhotoCards } from "../../shared/utils/variantMatrix";

const A = ["https://x/128-black-1.jpg", "https://x/128-black-2.jpg"];
const B = ["https://x/64-red-1.jpg", "https://x/64-red-2.jpg"];
const product = {
  mainImage: A[0],
  galleryImages: [A[1], B[0]],
  variants: [
    { name: "128 GB", images: A },
    { name: "64 GB", images: B },
  ],
};

describe("a variant shows only its own photos", () => {
  it("128 GB shows its photos, never the 64 GB ones (and the other way round)", () => {
    expect(variantPhotos(product, product.variants[0])).toEqual(A);
    expect(variantPhotos(product, product.variants[1])).toEqual(B);
  });
  it("duplicates and bad links are dropped", () => {
    expect(ownVariantPhotos({ images: [A[0], A[0], "", null, "https://api-preprod.phonepe.com/x.png"] })).toEqual([A[0]]);
    expect(ownVariantPhotos({ image: A[1] })).toEqual([A[1]]);
    expect(ownVariantPhotos({})).toEqual([]);
  });
  it("a variant without photos shows the product photos", () => {
    expect(variantPhotos(product, { name: "32 GB" })).toEqual([A[0], A[1], B[0]]);
    expect(variantPhotos(product, null)).toEqual([A[0], A[1], B[0]]);
    expect(variantPhotos({}, null)).toEqual([]);
  });
});

describe("photo cards (one per variant)", () => {
  it("a card per variant with its first photo; the selected variant's card is active", () => {
    const cards = variantPhotoCards(product, product.variants[1]);
    expect(cards.map((c) => c.image)).toEqual([A[0], B[0]]);
    expect(cards.map((c) => c.active)).toEqual([false, true]);
    expect(cards[1].variant.name).toBe("64 GB");
  });
  it("variants that share the first photo give one card; fewer than 2 cards = no cards", () => {
    const shared = { variants: [{ name: "a", images: A }, { name: "b", images: A }, { name: "c", images: B }] };
    expect(variantPhotoCards(shared, shared.variants[0]).map((c) => c.variant.name)).toEqual(["a", "c"]);
    expect(variantPhotoCards({ variants: [{ name: "a", images: A }, { name: "b", images: A }] }, null)).toEqual([]);
    expect(variantPhotoCards({ variants: [{ name: "a", images: A }, { name: "b" }] }, null)).toEqual([]);
    expect(variantPhotoCards({}, null)).toEqual([]);
  });
});

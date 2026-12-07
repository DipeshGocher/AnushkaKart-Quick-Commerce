import { buildCategoryIndex } from "../app/services/bulkProduct/categories.js";
import { commitPlan } from "../app/services/bulkProduct/commit.js";

const docs = [
  { _id: "h1", name: "Fashion", type: "header", status: "active" },
  { _id: "c1", name: "Shirts", type: "category", parentId: "h1", status: "active" },
  { _id: "h2", name: "Mobiles", type: "header", status: "active", productFormType: "mobile" },
  { _id: "c2", name: "Smartphones", type: "category", parentId: "h2", status: "active" },
];

describe("bulk upload: mobile header + brand link", () => {
  it("accepts a normal header", () => {
    const r = buildCategoryIndex(docs).resolve("Fashion > Shirts");
    expect(r.ok).toBe(true);
    expect(r.ref.formType).toBe("standard");
  });

  it("refuses a mobile header and sends the seller to Add Product", () => {
    const r = buildCategoryIndex(docs).resolve("Mobiles > Smartphones");
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Add Product/);
  });

  const plan = (brand) => ({
    products: [
      {
        key: "p1",
        name: "Shirt",
        status: "ok",
        draft: {
          name: "Shirt", sku: "S1", description: "d", brand, specifications: [], isReturnable: true, axes: [],
          variants: [{ price: 100, salePrice: 0, stock: 5, imageUrls: [] }],
          categoryRef: { headerId: "h1", categoryId: "c1", subcategoryId: null },
        },
      },
    ],
  });
  const deps = (brandFor, saved) => ({
    sellerId: "s1",
    moderation: {},
    fetchImage: async () => ({}),
    uploadImage: async () => "",
    makeUnique: { sku: async () => "S1", slug: async () => "shirt" },
    createProduct: async (d) => { saved.push(d); return { _id: "x1" }; },
    afterCreate: async () => {},
    brandFor,
  });

  it("links the brand text to the Brand master and uses its name", async () => {
    const saved = [];
    await commitPlan(plan("levis"), deps(async () => ({ _id: "b1", name: "Levis" }), saved));
    expect(saved[0].brandId).toBe("b1");
    expect(saved[0].brand).toBe("Levis");
  });

  it("keeps the typed brand when it is not in the master, and when the lookup fails", async () => {
    const a = [];
    await commitPlan(plan("Local Brand"), deps(async () => null, a));
    expect(a[0].brand).toBe("Local Brand");
    expect(a[0].brandId).toBeNull();
    const b = [];
    await commitPlan(plan("Local Brand"), deps(async () => { throw new Error("db"); }, b));
    expect(b[0].brand).toBe("Local Brand");
  });
});

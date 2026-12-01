import { pickTopDealProducts } from "../../modules/customer/utils/topDealsSelection.js";

const iphone = { _id: "p1", name: "I phone 18 pro max", price: 1000, salePrice: 0 };
const onSale = { _id: "p2", name: "Phone on sale", price: 900, salePrice: 700 };
const marked = { _id: "p3", name: "Marked phone", price: 500, isTopDeal: true };
const marked2 = { _id: "p4", name: "String-marked phone", price: 600, isTopDeal: "true" };
const plain = { _id: "p5", name: "Plain phone", price: 300 };
const all = [iphone, onSale, marked, marked2, plain];

const names = (list) => list.map((p) => p.name);

describe("Top Deals: only what the owner chose", () => {
  it("nothing ticked and nothing marked: the list is EMPTY (the section is hidden), the iPhone is not added by itself", () => {
    expect(pickTopDealProducts({ products: [iphone], selected: [] })).toEqual([]);
    expect(pickTopDealProducts({ products: [iphone] })).toEqual([]);
  });

  it("products with a sale price are not added by themselves", () => {
    expect(pickTopDealProducts({ products: [iphone, onSale, plain], selected: [] })).toEqual([]);
  });

  it("other products of the category are not used as filler", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ _id: `x${i}`, name: `X${i}`, price: 100 }));
    expect(pickTopDealProducts({ products: many, selected: ["x1"] }).map((p) => p._id)).toEqual(["x1"]);
  });

  it("the products ticked in Admin are shown, in the order they were chosen", () => {
    expect(names(pickTopDealProducts({ products: [iphone, onSale, plain], selected: ["p5", "p1"] }))).toEqual(["Plain phone", "I phone 18 pro max"]);
  });

  it("products with the 'Top Deal' tick are shown after the ticked ones (true or 'true')", () => {
    expect(names(pickTopDealProducts({ products: all, selected: ["p1"] }))).toEqual([
      "I phone 18 pro max",
      "Marked phone",
      "String-marked phone",
    ]);
    expect(names(pickTopDealProducts({ products: all, selected: [] }))).toEqual(["Marked phone", "String-marked phone"]);
  });

  it("a product that is both ticked and marked appears once", () => {
    expect(names(pickTopDealProducts({ products: all, selected: ["p3"] }))).toEqual(["Marked phone", "String-marked phone"]);
  });

  it("the server may send the ticked products as objects, even when the page list does not have them yet", () => {
    const fromServer = { _id: "p9", name: "Server copy", price: 800 };
    expect(names(pickTopDealProducts({ products: [], selected: [fromServer] }))).toEqual(["Server copy"]);
    expect(names(pickTopDealProducts({ products: [plain], selected: [fromServer, "p5"] }))).toEqual(["Server copy", "Plain phone"]);
  });

  it("an id that matches no product is ignored", () => {
    expect(pickTopDealProducts({ products: all, selected: ["nope"] }).map((p) => p._id)).toEqual(["p3", "p4"]);
  });

  it("at most 16 products", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ _id: `m${i}`, name: `M${i}`, price: 1, isTopDeal: true }));
    expect(pickTopDealProducts({ products: many, selected: [] })).toHaveLength(16);
  });
});

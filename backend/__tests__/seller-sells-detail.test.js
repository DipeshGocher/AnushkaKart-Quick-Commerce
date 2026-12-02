import { describe, expect, test } from "@jest/globals";
import { buildSellerSells } from "../app/services/admin/shared/sellerAdminUtils.js";

const id = (n) => `64b00000000000000000000${n}`;
const seller = (names) => ({ sellingCategories: names.map((n, i) => ({ headerId: id(i + 1), name: n })) });
const counts = (obj) => new Map(Object.entries(obj));
const names = new Map([[id(1), "Mobiles"], [id(2), "Electronics"], [id(3), "Fashion"], [id(4), "Grocery"]]);

describe("what a seller sells: chosen vs really selling", () => {
  test("each chosen Header gets its number of live products; 0 means none yet", () => {
    const r = buildSellerSells(seller(["Mobiles", "Electronics"]), counts({ [id(1)]: 12 }), names);
    expect(r.sellsDetail).toEqual([{ name: "Mobiles", productCount: 12 }, { name: "Electronics", productCount: 0 }]);
    expect(r.sellsExtra).toEqual([]);
  });

  test("a Header he sells in but did not choose is listed as extra, biggest first", () => {
    const r = buildSellerSells(seller(["Mobiles"]), counts({ [id(1)]: 2, [id(3)]: 3, [id(4)]: 7 }), names);
    expect(r.sellsDetail).toEqual([{ name: "Mobiles", productCount: 2 }]);
    expect(r.sellsExtra).toEqual([{ name: "Grocery", productCount: 7 }, { name: "Fashion", productCount: 3 }]);
  });

  test("order of the chosen Headers is kept; a Header with no name or no products is not listed", () => {
    const r = buildSellerSells(seller(["Electronics", "Mobiles"]), counts({ [id(9)]: 5, [id(3)]: 0 }), names);
    expect(r.sellsDetail.map((d) => d.name)).toEqual(["Electronics", "Mobiles"]);
    expect(r.sellsExtra).toEqual([]);
  });

  test("an old seller with only a text: the text is shown (number unknown) and real Headers are extra, same name not twice", () => {
    const r = buildSellerSells({ category: "grocery" }, counts({ [id(4)]: 5, [id(1)]: 2 }), names);
    expect(r.sellsDetail).toEqual([{ name: "grocery", productCount: null }]);
    expect(r.sellsExtra).toEqual([{ name: "Mobiles", productCount: 2 }]); // Grocery is not repeated
  });

  test("a seller who said nothing and has no products", () => {
    expect(buildSellerSells({}, new Map(), names)).toEqual({ sellsDetail: [], sellsExtra: [] });
  });
});

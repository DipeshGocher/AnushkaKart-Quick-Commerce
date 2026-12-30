import { headerChoices, codAdvancePayload, codAdvanceProblem, codAdvanceRows } from "../../modules/admin/utils/codAdvanceForm.js";
import { getCodAdvance, keepAdvanceFlag } from "../../shared/utils/codAdvance.js";

describe("COD advance: admin form", () => {
  it("offers only the header categories, without the All tab", () => {
    const tree = [
      { _id: "a", name: "All", slug: "all", type: "header" },
      { _id: "h", name: "Electronics", type: "header", children: [{ _id: "c", name: "Mobiles", type: "category" }] },
      { _id: "x", name: "Loose category", type: "category" },
    ];
    expect(headerChoices(tree)).toEqual([{ id: "h", name: "Electronics" }]);
  });

  it("ignores the amount of a switched-off category unless it is usable", () => {
    const off = { category: "h", type: "fixed", value: "", enabled: false };
    expect(codAdvanceProblem([off])).toBe("");
    expect(codAdvancePayload([off])).toEqual({ rules: [] });
    expect(codAdvancePayload([{ ...off, value: "200" }])).toEqual({
      rules: [{ category: "h", type: "fixed", value: 200, enabled: false }],
    });
  });

  it("reads saved rules, checks them and sends numbers", () => {
    const rows = codAdvanceRows([{ category: "h", type: "fixed", value: 500 }]);
    expect(codAdvanceProblem(rows)).toBe("");
    expect(codAdvancePayload(rows)).toEqual({ rules: [{ category: "h", type: "fixed", value: 500, enabled: true }] });
    expect(codAdvanceProblem([{ ...rows[0], value: "" }])).not.toBe("");
    expect(codAdvanceProblem([{ ...rows[0], type: "percent", value: "120" }])).not.toBe("");
  });
});

describe("COD advance on an order", () => {
  const order = (status, amount = 500) => ({ pricing: { total: 1070 }, codAdvance: { status, amount } });

  it("shows the cash still due, and nothing for an ordinary order", () => {
    expect(getCodAdvance(order("PAID"))).toMatchObject({ amount: 500, cashDue: 570, pending: false });
    expect(getCodAdvance(order("PENDING")).pending).toBe(true);
    expect(getCodAdvance({ pricing: { total: 10 } })).toBeNull();
  });

  it("asks the admin only when a paid advance is at stake", () => {
    const never = () => { throw new Error("should not ask"); };
    expect(keepAdvanceFlag({}, never)).toEqual({});
    expect(keepAdvanceFlag(order("PENDING"), never)).toEqual({});
    expect(keepAdvanceFlag(order("PAID"), () => true)).toEqual({ keepCodAdvance: true });
    expect(keepAdvanceFlag(order("PAID"), () => false)).toEqual({});
  });
});

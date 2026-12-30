import { codCashDue, computeCodAdvance, validateCodAdvanceRules } from "../app/utils/codAdvance.js";

const MOBILE = "a".repeat(24);
const ACCESSORY = "b".repeat(24);
const SUB = "c".repeat(24);
const rules = [
  { category: MOBILE, type: "fixed", value: 500 },
  { category: ACCESSORY, type: "percent", value: 10 },
];
const item = (categoryId, price, quantity = 1, extra = {}) => ({ categoryId, price, quantity, ...extra });
const run = (orders, r = rules) => computeCodAdvance({ rules: r, orders });
const sum = (list) => Math.round(list.reduce((a, b) => a + b, 0) * 100) / 100;

describe("COD advance amount", () => {
  it("is charged once, the biggest matching rule", () => {
    expect(run([{ total: 20000, items: [item(MOBILE, 9000, 2)] }]).amount).toBe(500);
    expect(run([{ total: 20000, items: [item(MOBILE, 9000), item(ACCESSORY, 8000)] }]).amount).toBe(800);
    expect(run([{ total: 500, items: [item("d".repeat(24), 400)] }]).amount).toBe(0);
  });

  it("uses the most specific rule, and ignores switched-off ones", () => {
    const special = [...rules, { category: SUB, type: "fixed", value: 100 }];
    const order = { total: 5000, items: [item(MOBILE, 4000, 1, { subcategoryId: SUB })] };
    expect(run([order], special).amount).toBe(100);
    expect(run([order], [rules[0], { category: SUB, type: "fixed", value: 100, enabled: false }]).amount).toBe(500);
  });

  it("is never more than what is payable, and is zero when nothing is payable", () => {
    expect(run([{ total: 320.5, items: [item(MOBILE, 300)] }]).amount).toBe(320.5);
    expect(run([{ total: 0, items: [item(MOBILE, 300)] }]).amount).toBe(0);
  });

  it("splits over the covered orders first and always adds up to the paise", () => {
    const two = run([
      { total: 333.33, items: [item(MOBILE, 300)] },
      { total: 666.67, items: [item(MOBILE, 600)] },
      { total: 1000, items: [] },
    ]);
    expect(two.shares[2]).toBe(0);
    expect(sum(two.shares)).toBe(two.amount);
    const spill = run([{ total: 200, items: [item(MOBILE, 100)] }, { total: 1000, items: [] }]);
    expect(spill.shares).toEqual([200, 300]);
    for (let total = 1; total < 400; total += 7) {
      const r = run([{ total: total + 0.37, items: [item(MOBILE, total)] }, { total: 2 * total + 0.11, items: [item(MOBILE, total)] }]);
      expect(sum(r.shares)).toBe(r.amount);
      expect(r.shares[0]).toBeLessThanOrEqual(total + 0.37);
    }
  });

  it("cash due is the total less the advance", () => {
    expect(codCashDue({ paymentBreakdown: { grandTotal: 1070 }, codAdvance: { amount: 500 } })).toBe(570);
    expect(codCashDue({ pricing: { total: 400 } })).toBe(400);
  });

  it("refuses bad admin input", () => {
    for (const bad of [
      null,
      [{ category: "x", type: "fixed", value: 500 }],
      [{ category: MOBILE, type: "other", value: 500 }],
      [{ category: MOBILE, type: "fixed", value: 10.5 }],
      [{ category: MOBILE, type: "percent", value: 101 }],
      [{ category: MOBILE, type: "fixed", value: 5 }, { category: MOBILE, type: "fixed", value: 6 }],
    ]) {
      expect(() => validateCodAdvanceRules(bad)).toThrow();
    }
    expect(validateCodAdvanceRules([])).toEqual([]);
  });
});

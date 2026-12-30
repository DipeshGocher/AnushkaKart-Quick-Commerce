/**
 * COD advance: for the categories the admin picked, a Cash on Delivery order needs a part of the money
 * paid online first. The rest stays Cash on Delivery. Pure functions, no database.
 *
 *   - Charged ONCE per checkout: two phones, or a phone and an accessory, still pay one advance. When more
 *     than one category rule matches, the biggest amount wins.
 *   - A "fixed" rule is that many rupees; a "percent" rule is that percent of the price of the items it covers.
 *   - Never more than what the customer has to pay.
 *
 * On each order, `codAdvance.amount` is its share. The customer pays the rider or courier only
 * `total - share` (codCashDue).
 */

export const COD_ADVANCE_STATUS = Object.freeze({
  PENDING: "PENDING", // order created, advance not paid yet: not a real order for the seller or admin
  PAID: "PAID",
  REFUNDED: "REFUNDED", // order cancelled on our side: given back to the customer's wallet
  FORFEITED: "FORFEITED", // customer cancelled or refused: the platform keeps it
});

export const MAX_COD_ADVANCE_RULES = 200;

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function badInput(message) {
  const e = new Error(message);
  e.statusCode = 400;
  return e;
}

export function codAdvanceAmount(order) {
  return round2(Math.max(num(order?.codAdvance?.amount), 0));
}

/** Money still to be collected in cash on delivery. */
export function codCashDue(order) {
  const total = num(order?.paymentBreakdown?.grandTotal ?? order?.pricing?.total);
  return round2(Math.max(total - codAdvanceAmount(order), 0));
}

export function isCodAdvancePending(order) {
  return order?.codAdvance?.status === COD_ADVANCE_STATUS.PENDING;
}

/** The same "money still in cash" figure, for MongoDB aggregations. */
export function codCashDueExpression(prefix = "$") {
  return {
    $max: [
      {
        $subtract: [
          { $ifNull: [`${prefix}paymentBreakdown.grandTotal`, { $ifNull: [`${prefix}pricing.total`, 0] }] },
          { $ifNull: [`${prefix}codAdvance.amount`, 0] },
        ],
      },
      0,
    ],
  };
}

/** Validates what the admin page sends. Returns the clean list or throws a 400. */
export function validateCodAdvanceRules(input) {
  if (!Array.isArray(input)) throw badInput("COD advance: the list of categories is missing.");
  if (input.length > MAX_COD_ADVANCE_RULES) {
    throw badInput(`COD advance: at most ${MAX_COD_ADVANCE_RULES} categories.`);
  }
  const seen = new Set();
  return input.map((row) => {
    const category = String(row?.category || "").trim();
    if (!/^[a-f0-9]{24}$/i.test(category)) throw badInput("COD advance: choose a category.");
    if (seen.has(category)) throw badInput("COD advance: the same category is added twice.");
    seen.add(category);
    const type = row?.type;
    if (type !== "fixed" && type !== "percent") throw badInput("COD advance: choose Fixed amount or Percent.");
    const value = Number(row?.value);
    if (type === "fixed" && !(Number.isInteger(value) && value >= 1 && value <= 100000)) {
      throw badInput("COD advance: the fixed amount must be a whole number from 1 to 100000 rupees.");
    }
    if (type === "percent" && !(Number.isFinite(value) && value >= 1 && value <= 100)) {
      throw badInput("COD advance: the percent must be from 1 to 100.");
    }
    return { category, type, value: round2(value), enabled: row?.enabled !== false };
  });
}

/**
 * The rule that covers one item: its own sub category first, then category, then header category.
 * A switched-off rule counts as no rule, so a parent category's rule still applies.
 */
function ruleForItem(item, byCategory) {
  for (const id of [item?.subcategoryId, item?.categoryId, item?.headerCategoryId]) {
    const rule = id ? byCategory.get(String(id)) : null;
    if (rule) return rule;
  }
  return null;
}

/**
 * @param {object} args
 * @param {Array} args.rules stored rules ({category, type, value, enabled})
 * @param {Array<{items: Array, total: number}>} args.orders one entry per seller order of the checkout
 * @returns {{ amount: number, shares: number[] }} the advance of the checkout and each order's part of it
 */
export function computeCodAdvance({ rules = [], orders = [] } = {}) {
  const byCategory = new Map(
    (rules || [])
      .filter((r) => r && r.enabled !== false && num(r.value) > 0)
      .map((r) => [String(r.category), r]),
  );
  const none = { amount: 0, shares: orders.map(() => 0) };
  if (!byCategory.size || !orders.length) return none;

  const coveredValue = new Map(); // rule -> price of the items it covers
  const covered = orders.map(() => false);
  orders.forEach((order, index) => {
    for (const item of order.items || []) {
      const rule = ruleForItem(item, byCategory);
      if (!rule) continue;
      covered[index] = true;
      coveredValue.set(rule, num(coveredValue.get(rule)) + num(item.price) * num(item.quantity));
    }
  });
  if (!coveredValue.size) return none;

  let wanted = 0;
  for (const [rule, value] of coveredValue) {
    const amount = rule.type === "percent" ? (value * num(rule.value)) / 100 : num(rule.value);
    wanted = Math.max(wanted, Math.round(amount));
  }

  const totals = orders.map((o) => Math.max(Math.round(num(o.total) * 100), 0)); // paise
  const payable = totals.reduce((a, b) => a + b, 0);
  const amountPaise = Math.min(wanted * 100, payable);
  if (amountPaise < 100) return none; // nothing sensible to charge online

  const shares = splitPaise(amountPaise, totals, covered);
  return { amount: round2(amountPaise / 100), shares: shares.map((p) => round2(p / 100)) };
}

/**
 * Splits the advance over the orders by their totals: first over the orders that have covered items, and
 * only what does not fit there over the others. No order gets more than its own total.
 */
function splitPaise(amount, totals, covered) {
  const shares = totals.map(() => 0);
  let left = amount;
  for (const group of [true, false]) {
    const indexes = totals.map((_, i) => i).filter((i) => covered[i] === group && totals[i] > 0);
    const room = indexes.reduce((sum, i) => sum + totals[i], 0);
    if (!room || left <= 0) continue;
    const take = Math.min(left, room);
    let given = 0;
    for (const i of indexes) {
      shares[i] = Math.floor((take * totals[i]) / room);
      given += shares[i];
    }
    // rounding leftovers (a few paise) go to whoever still has room
    for (const i of indexes) {
      if (given >= take) break;
      const extra = Math.min(take - given, totals[i] - shares[i]);
      shares[i] += extra;
      given += extra;
    }
    left -= take;
  }
  return shares;
}

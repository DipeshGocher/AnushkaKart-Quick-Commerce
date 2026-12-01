/**
 * Fees & Charges: what the customer pays for delivery, what the rider earns for it, and what the admin keeps.
 *
 * These formulas are the same ones the server uses at checkout (backend deliveryChargeService /
 * riderEarningService):
 *   fixed mode      the same amount for every order
 *   distance mode   the starting amount up to the starting distance, then the extra rate for every further km
 *                   (a part of a km counts as a whole km: 4.2 km with a 4 km start = 1 extra km)
 */
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const distanceAmount = (km, baseDistance, baseAmount, extraPerKm) => {
  if (km <= baseDistance) return baseAmount;
  return baseAmount + Math.ceil(km - baseDistance) * extraPerKm;
};

export function customerChargeAt(cfg = {}, km = 0) {
  if (cfg.customerPricingType === 'fixed') return num(cfg.customerFixedCharge);
  return round2(distanceAmount(num(km), num(cfg.customerBaseDistance), num(cfg.customerBaseCharge), num(cfg.customerExtraPerKm)));
}

export function riderPayAt(cfg = {}, km = 0) {
  if (cfg.riderEarningType === 'fixed') return num(cfg.riderFixedEarning);
  return round2(distanceAmount(num(km), num(cfg.riderBaseDistance), num(cfg.riderBaseEarning), num(cfg.riderExtraPerKm)));
}

/** The distances shown in the "what you keep" table. */
export const MARGIN_DISTANCES = [1, 2, 3, 4, 5, 6, 8, 10, 15];

export function marginRows(cfg = {}, distances = MARGIN_DISTANCES) {
  return distances.map((km) => {
    const customer = customerChargeAt(cfg, km);
    const rider = riderPayAt(cfg, km);
    return { km, customer, rider, keep: round2(customer - rider) };
  });
}

const kmRange = (rows) => {
  if (rows.length === 0) return '';
  const first = rows[0].km;
  const last = rows[rows.length - 1].km;
  return first === last ? `${first} km` : `${first} to ${last} km`;
};

/**
 * A plain-language verdict on the margin:
 *   level "loss"  on some distances the rider earns MORE than the customer pays
 *   level "none"  on some distances the admin keeps nothing from delivery
 *   level "ok"    the admin keeps something on every distance
 */
export function marginVerdict(cfg = {}) {
  const rows = marginRows(cfg);
  const losing = rows.filter((r) => r.keep < 0);
  const zero = rows.filter((r) => r.keep === 0);

  if (losing.length > 0) {
    const worst = losing.reduce((a, b) => (b.keep < a.keep ? b : a));
    return {
      level: 'loss',
      rows,
      message:
        `Careful: on deliveries of ${kmRange(losing)} the rider earns MORE than the customer pays. ` +
        `At ${worst.km} km the customer pays ₹${worst.customer} and the rider earns ₹${worst.rider}, so you lose ₹${Math.abs(worst.keep)} on every such delivery. ` +
        `Lower the rider's pay or raise the customer's charge.`,
    };
  }
  if (zero.length > 0) {
    return {
      level: 'none',
      rows,
      message: `On deliveries of ${kmRange(zero)} you keep ₹0 from delivery: the rider gets everything the customer pays. Your income there is only the commission.`,
    };
  }
  return { level: 'ok', rows, message: 'Good: you keep something from delivery at every distance shown.' };
}

/** A worked example in plain words, so the owner can check the numbers at a glance. */
export function describeCustomerCharge(cfg = {}) {
  if (cfg.customerPricingType === 'fixed') {
    return `Every order pays ₹${num(cfg.customerFixedCharge)} for delivery, near or far.`;
  }
  const base = num(cfg.customerBaseDistance);
  const charge = num(cfg.customerBaseCharge);
  const extra = num(cfg.customerExtraPerKm);
  const sample = base + 3;
  return `Up to ${base} km the customer pays ₹${charge}. Example: for ${sample} km he pays ₹${charge} + 3 km × ₹${extra} = ₹${customerChargeAt(cfg, sample)}.`;
}

export function describeRiderPay(cfg = {}) {
  if (cfg.riderEarningType === 'fixed') {
    return `The rider earns ₹${num(cfg.riderFixedEarning)} for every delivery, near or far.`;
  }
  const base = num(cfg.riderBaseDistance);
  const pay = num(cfg.riderBaseEarning);
  const extra = num(cfg.riderExtraPerKm);
  const sample = base + 3;
  return `Up to ${base} km the rider earns ₹${pay}. Example: for ${sample} km he earns ₹${pay} + 3 km × ₹${extra} = ₹${riderPayAt(cfg, sample)}.`;
}

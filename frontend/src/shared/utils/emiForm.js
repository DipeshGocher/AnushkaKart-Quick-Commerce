/** Smallest whole-rupee down payment the admin's minimum % allows for this price. */
export function minDownPaymentAmount(price, minPercent) {
  const p = Number(price) || 0;
  const pct = Number(minPercent) || 0;
  // The tiny subtraction keeps 35% of 18000 = 6300.0000000001 from becoming 6301.
  return Math.max(0, Math.ceil((p * pct) / 100 - 1e-9));
}

/**
 * What the down payment field is filled with when the calculator opens: the admin's default share of the
 * price, rounded up to a whole rupee, and never below the minimum.
 */
export function defaultDownPaymentAmount(price, defaultPercent, minPercent) {
  const p = Number(price) || 0;
  const pct = Number(defaultPercent) || 0;
  const fromDefault = Math.max(0, Math.ceil((p * pct) / 100 - 1e-9));
  return Math.max(fromDefault, minDownPaymentAmount(p, minPercent));
}

/**
 * Live check of what the customer typed as down payment. Returns
 * { ok, error, minAmount, percent } - `error` is shown straight away under the field.
 */
export function checkDownPayment(price, minPercent, value) {
  const p = Number(price) || 0;
  const minAmount = minDownPaymentAmount(p, minPercent);
  const raw = String(value ?? "").trim();
  if (raw === "") return { ok: false, error: "Enter your down payment.", minAmount, percent: 0 };
  const down = Number(raw);
  const percent = p > 0 ? (down / p) * 100 : 0;
  if (!Number.isFinite(down) || down < 0) return { ok: false, error: "Enter a valid down payment.", minAmount, percent };
  if (down < minAmount) {
    return { ok: false, error: `Minimum down payment is ₹${minAmount.toLocaleString("en-IN")} (${Number(minPercent)}%). Please enter at least this amount.`, minAmount, percent };
  }
  if (down >= p) return { ok: false, error: "Down payment must be less than the product price.", minAmount, percent };
  return { ok: true, error: "", minAmount, percent };
}

/**
 * Customer-side checks for the finance quotation form. The server repeats every check;
 * this only gives the customer an instant, clear message.
 * Returns an error message, or "" when the form is fine.
 */
export function validateEmiForm({ name, phone, pan, aadhaar }, { hasResult = true } = {}) {
  if (!hasResult) return "Enter your down payment and choose the EMI duration first.";
  if (String(name || "").trim().length < 2) return "Enter your full name.";
  if (!/^[6-9]\d{9}$/.test(String(phone || "").trim())) return "Enter a valid 10 digit mobile number.";
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(pan).trim().toUpperCase())) return "PAN looks wrong (example: ABCDE1234F).";
  if (aadhaar && !/^\d{12}$/.test(String(aadhaar).trim())) return "Aadhaar must be 12 digits.";
  return "";
}

/**
 * The ONE "Finance charge" the customer sees: everything paid on top of the loan
 * (the monthly rate set by the admin, flat or reducing, plus the slab charge).
 */
export function emiFinanceCharge(result) {
  if (!result) return null;
  return (Math.round(Number(result.totalPayable) * 100) - Math.round(Number(result.financeAmount) * 100)) / 100;
}

/**
 * What the mobile finally costs on EMI: the down payment paid now plus every EMI
 * (= price + finance charge). Added in paise so no float dust shows up.
 */
export function emiTotalPrice(result) {
  if (!result) return null;
  return (Math.round(Number(result.downPayment) * 100) + Math.round(Number(result.totalPayable) * 100)) / 100;
}

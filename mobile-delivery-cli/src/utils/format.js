// Small number / date helpers shared by the delivery pages.
export const rupees = (n, decimals = 2) =>
  "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: 2 });
export const rupeesShort = (n) => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const shortDate = (d) => {
  if (!d) return "";
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? "" : x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
export const shortTime = (d) => {
  if (!d) return "";
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? "" : x.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
};
// The server's message for a failed call (never the raw error object).
export const apiMessage = (err, fallback) => err?.response?.data?.message || fallback;

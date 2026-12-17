// Order ids for which the incoming-offer alert must never show again (accepted, skipped, taken by someone else).
// The web keeps them in sessionStorage (one browser session); here they live in memory (one app run).
// Bounded: at most MAX_ENTRIES, and an id older than ENTRY_TTL_MS can resurface if the dispatcher offers it again.
const MAX_ENTRIES = 200;
const ENTRY_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours covers a single rider shift

let entries = []; // [{ id, ts }]

const fresh = () => {
  const now = Date.now();
  return entries.filter((e) => ENTRY_TTL_MS <= 0 || now - e.ts <= ENTRY_TTL_MS);
};

export function loadHandledIncomingOrderIds() {
  entries = fresh();
  return entries.map((e) => e.id);
}

export function markIncomingOrderHandled(orderId) {
  if (!orderId) return;
  const id = String(orderId);
  entries = fresh().filter((e) => e.id !== id);
  entries.push({ id, ts: Date.now() });
  entries = entries.slice(-MAX_ENTRIES);
}

export function clearHandledIncomingOrders() {
  entries = [];
}

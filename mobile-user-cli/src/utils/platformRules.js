// Port of the customer part of frontend/src/shared/utils/platformRules.js (payment modes for a checkout).
const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);

export function paymentFormFromSettings(settings) {
  const pm = settings?.paymentModes || {};
  return {
    local: { cod: bool(pm.local?.cod, true), online: bool(pm.local?.online, true), upiQr: bool(pm.local?.upiQr, true) },
    shiprocket: { cod: bool(pm.shiprocket?.cod, true), online: bool(pm.shiprocket?.online, true), upiQr: bool(pm.shiprocket?.upiQr, true) },
  };
}

// The server's answer for this exact cart wins; else the admin's settings for the delivery type.
export function visiblePaymentModes({ preview, settings, fulfillmentType }) {
  const fromServer = preview?.allowedPaymentModes || preview?.breakdown?.allowedPaymentModes;
  if (fromServer && typeof fromServer === "object") {
    return { cod: !!fromServer.COD, online: !!fromServer.ONLINE, upiQr: !!fromServer.UPI_QR };
  }
  const form = paymentFormFromSettings(settings);
  const side = fulfillmentType === "SHIPROCKET" ? form.shiprocket : form.local;
  const upiMissing = settings && typeof settings.upiId === "string" && !settings.upiId.trim();
  return { cod: side.cod, online: side.online, upiQr: side.upiQr && !upiMissing };
}

// The accordion that opens first: online, then QR, then cash.
export function firstOpenMode(modes) {
  if (modes.online) return "online";
  if (modes.upiQr) return "upi_qr";
  if (modes.cod) return "cod";
  return null;
}

// Return window label for a customer's order (4 hours / 7 days ...), used by the order screens.
export const MAX_RETURN_WINDOW_DAYS = 90;
const windowLabel = (value, unit) => {
  const n = Number(value);
  const one = n === 1;
  return unit === "days" ? `${n} ${one ? "day" : "days"}` : `${n} ${one ? "hour" : "hours"}`;
};
export function labelFromMinutes(minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (m >= 1440 && m % 1440 === 0) return windowLabel(m / 1440, "days");
  if (m >= 60 && m % 60 === 0) return windowLabel(m / 60, "hours");
  return `${m} minutes`;
}
export function customerReturnMinutes(settings, isShiprocket) {
  const rw = settings?.returnWindows || {};
  const side = isShiprocket ? rw.shiprocket : rw.local;
  if (side && Number.isFinite(Number(side.value)) && (side.unit === "hours" || side.unit === "days")) {
    return Number(side.value) * (side.unit === "days" ? 1440 : 60);
  }
  return isShiprocket ? 7 * 1440 : 4 * 60;
}
export function customerReturnLabel(settings, isShiprocket, order = null) {
  const delivered = order?.deliveredAt ? new Date(order.deliveredAt).getTime() : NaN;
  const expires = order?.returnWindowExpiresAt ? new Date(order.returnWindowExpiresAt).getTime() : NaN;
  if (Number.isFinite(delivered) && Number.isFinite(expires) && expires > delivered) return labelFromMinutes((expires - delivered) / 60000);
  return labelFromMinutes(customerReturnMinutes(settings, isShiprocket));
}

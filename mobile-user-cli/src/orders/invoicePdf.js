import * as Print from "../native/print";
import * as Sharing from "../native/sharing";

// The web InvoiceModal prints the page (window.print). The app builds the same invoice as a PDF with expo-print and
// opens the share sheet (save / print / WhatsApp). Docs: docs.expo.dev/versions/v58.0.0/sdk/print and /sharing.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

export function buildInvoiceHtml({ order, settings }) {
  const appName = settings?.appName || "App";
  const color = settings?.primaryColor || "#6666FF";
  const p = order.pricing || {};
  const rows = (order.items || [])
    .map((item) => `<tr><td>${esc(item.name || item.product?.name)}</td><td class="r">${esc(item.quantity || item.qty)}</td><td class="r b">₹${esc(item.price)}</td></tr>`)
    .join("");
  const line = (label, value, extra = "") => `<div class="line ${extra}"><span>${esc(label)}</span><span>${esc(value)}</span></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body{font-family:Arial,sans-serif;color:#1e293b;margin:0;padding:24px}
  h1{margin:0;font-size:24px;color:${esc(color)}}
  .muted{font-size:12px;color:#64748b;margin-top:4px}
  .top{display:flex;justify-content:space-between;gap:16px}
  table{width:100%;border-collapse:collapse;margin:20px 0;border:1px solid #f1f5f9}
  th{background:#f8fafc;color:#64748b;text-align:left;padding:10px 12px;font-size:13px}
  td{padding:10px 12px;font-size:13px;border-top:1px solid #f8fafc}
  .r{text-align:right}.b{font-weight:700}
  .line{display:flex;justify-content:space-between;font-size:13px;color:#64748b;padding:3px 0}
  .green{color:#16a34a}
  .total{font-size:16px;font-weight:900;color:#1e293b;border-top:1px solid #f1f5f9;margin-top:6px;padding-top:8px}
</style></head><body>
<div class="top"><div>
  <h1>${esc(appName)}</h1>
  <div class="muted">${esc(settings?.companyName || "Quick Commerce")}<br>${esc(settings?.address || "—")}</div>
  <p style="font-size:13px;margin:14px 0 2px"><b>Order ID:</b> #${esc(order.orderId || order.id)}</p>
  <p style="font-size:13px;margin:0"><b>Date:</b> ${order.createdAt ? esc(new Date(order.createdAt).toLocaleDateString()) : "—"}</p>
</div><div style="text-align:right"><b style="font-size:13px">Bill To:</b><div class="muted">${esc(order.address?.name)}<br>${esc(order.address?.phone)}</div></div></div>
<table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th></tr></thead><tbody>${rows}</tbody></table>
${line("Subtotal", `₹${p.subtotal || 0}`)}
${line("Delivery Fee", `₹${p.deliveryFee || 0}`)}
${(p.codFee || 0) > 0 ? line("COD Fee", `₹${p.codFee}`) : ""}
${(p.packagingFee || 0) > 0 ? line("Packaging Fee", `₹${p.packagingFee}`) : ""}
${(p.discount || 0) > 0 ? line("Discount", `- ₹${p.discount}`, "green") : ""}
${line("Tax (GST)", `₹${p.gst || 0}`)}
${line("Grand Total", `₹${p.total || 0}`, "total")}
${order.codAdvance?.status === "PAID" ? line("Advance paid online", `₹${order.codAdvance.amount}`) + line("To pay on delivery", `₹${Math.max(0, (p.total || 0) - (order.codAdvance.amount || 0))}`) : ""}
</body></html>`;
}

export async function shareInvoicePdf({ order, settings }) {
  const { uri } = await Print.printToFileAsync({ html: buildInvoiceHtml({ order, settings }) });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone.");
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: `Invoice ${order.orderId || ""}`, UTI: "com.adobe.pdf" });
}

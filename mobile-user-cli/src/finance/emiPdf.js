import { emiTotalPrice } from "./emiForm";
// EMI quotation -> PDF. Same page as the web (frontend/src/shared/utils/emiPdf.js): compact sheet with Hindi labels.
// The web draws it with html2canvas + jsPDF; the app turns the same HTML into a PDF file with expo-print and
// opens the share sheet (save / WhatsApp / Drive ...). Docs: docs.expo.dev/versions/v58.0.0/sdk/print and /sharing.
import * as Print from "../native/print";
import * as Sharing from "../native/sharing";
import { formatCount } from "../utils/productUtils";

/** Always with paise (₹4,188.34, ₹10,800.00): the EMIs are exact to the paisa, nothing may be rounded away. */
export const emiMoney = (n) => {
  const v = Math.abs(Number(n) || 0);
  const fixed = v.toFixed(2);
  const [whole, paise] = fixed.split(".");
  return `${Number(n) < 0 ? "-" : ""}₹${formatCount(Number(whole))}.${paise}`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "05 Dec 2026" from "2026-12-05". */
export function emiDate(iso) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return "—";
  return `${String(d).padStart(2, "0")} ${MONTHS[m - 1]} ${y}`;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

/** Pure: the HTML of the quotation page. Everything the customer typed is escaped. */
export function buildEmiPdfHtml({ quote, print }) {
  const r = quote.result;
  const shop = print?.shop || {};
  const terms = Array.isArray(print?.terms) ? print.terms : [];
  const product = `${quote.product.name}${quote.product.variantName ? ` (${quote.product.variantName})` : ""}`;
  const lateFee = Number(print?.lateFee) > 0 ? `विलंब शुल्क (देय तारीख के बाद): ${emiMoney(print.lateFee)}` : "";
  const row = (label, value) => `<div class="cell"><b>${esc(label)}</b> ${esc(value)}</div>`;
  const scheduleRows = r.schedule.map((s) => `<tr><td>${s.no}</td><td>${esc(emiDate(s.dueDate))}</td><td>${esc(emiMoney(s.amount))}</td><td></td></tr>`).join("");

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page{size:A4;margin:8mm}
  body{margin:0;background:#fff}
  .emi-paper{width:100%;box-sizing:border-box;padding:6px 4px;background:#fff;color:#30343b;font-family:Arial,"Noto Sans Devanagari","Nirmala UI",sans-serif;font-size:12px;line-height:1.35}
  .emi-paper .head{text-align:center;border-bottom:1px solid #d8dce2;padding-bottom:8px;margin-bottom:8px}
  .emi-paper .shop{font-size:22px;font-weight:800;color:#293342}
  .emi-paper .meta{font-size:11px;color:#555e6b;margin-top:3px}
  .emi-paper h2{background:#f7e8f0;color:#8a365e;font-size:13px;padding:6px 8px;margin:10px 0 4px;break-after:avoid}
  .emi-paper .grid{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #d5d8de;border-left:1px solid #d5d8de}
  .emi-paper .cell{border-right:1px solid #d5d8de;border-bottom:1px solid #d5d8de;padding:6px 8px;overflow-wrap:anywhere;break-inside:avoid}
  .emi-paper .cell.full{grid-column:1/-1}
  .emi-paper .cell b{display:inline-block;min-width:110px;color:#3e3e48}
  .emi-paper table{border-collapse:collapse;width:100%;font-size:11.5px}
  .emi-paper th{background:#f7e8f0;color:#6d2949;font-weight:800}
  .emi-paper th,.emi-paper td{border:1px solid #d5d8de;padding:5px 8px;text-align:left}
  .emi-paper tr{break-inside:avoid}
  .emi-paper ol{margin:6px 0;padding-left:20px;font-size:10.5px;color:#363a42}
  .emi-paper li{margin:3px 0;break-inside:avoid}
  .emi-paper .signs{display:grid;grid-template-columns:1fr 1fr 1fr;gap:18px;margin-top:38px;font-size:11px;break-inside:avoid}
  .emi-paper .sign{border-top:1px solid #777;padding-top:6px;text-align:center}
  .emi-paper .foot{font-size:10px;text-align:center;color:#555;margin-top:12px;padding-top:6px;border-top:1px solid #ddd;break-inside:avoid}
</style></head><body>
<div class="emi-paper">
  <div class="head">
    <div class="shop">${esc(shop.name || "Anushka Mobile Gallery")}</div>
    <div class="meta">${esc(shop.address || "")}${shop.address && shop.phone ? "<br>" : ""}${shop.phone ? "मोबाइल: " + esc(shop.phone) : ""}</div>
  </div>
  <h2 style="text-align:center">EMI विवरण / EMI स्ट्रक्चर</h2>
  <div class="grid">
    ${row("कोटेशन नंबर", quote.quoteId)}
    ${row("दिनांक", emiDate(r.financeDate))}
    ${row("कस्टमर नाम", quote.customer.name)}
    ${row("कस्टमर मोबाइल", quote.customer.phone)}
    <div class="cell full"><b>मोबाइल / मॉडल</b> ${esc(product)}</div>
  </div>
  <h2>फाइनेंस का हिसाब</h2>
  <div class="grid">
    ${row("मोबाइल की कीमत", emiMoney(r.price))}
    ${row("डाउन पेमेंट", emiMoney(r.downPayment))}
    ${row("फाइनेंस रकम", emiMoney(r.financeAmount))}
    ${row("ब्याज का प्रकार", r.interestType === "reducing" ? "रिड्यूसिंग" : "फ्लैट")}
    ${row("फाइनेंस चार्ज", emiMoney(r.fileCharge))}
    ${row("ब्याज", emiMoney(r.interest ?? r.remainingInterest))}
    ${row("कुल देय रकम", emiMoney(r.totalPayable))}
    ${row("EMI अवधि", r.months + " महीने")}
    ${row(r.emiVaries ? "पहली EMI" : "मासिक EMI", emiMoney(r.monthlyEmi))}
    ${row("पहली EMI तारीख", emiDate(r.firstEmiDate))}
    <div class="cell full"><b>मोबाइल की कुल कीमत (EMI पर)</b> <strong>${esc(emiMoney(emiTotalPrice(r)))}</strong> (डाउन पेमेंट + सभी EMI)</div>
  </div>
  <h2>EMI विवरण — किस्तों का स्ट्रक्चर</h2>
  <table>
    <thead><tr><th>किस्त नं.</th><th>देय तारीख</th><th>राशि</th><th>EMI जमा दिनांक / हस्ताक्षर</th></tr></thead>
    <tbody>${scheduleRows}</tbody>
    <tfoot><tr><th colspan="2">कुल देय EMI राशि</th><th colspan="2">${esc(emiMoney(r.totalPayable))}</th></tr></tfoot>
  </table>
  <h2>नियम एवं शर्तें</h2>
  <ol>${terms.map((t) => `<li>${esc(t)}</li>`).join("")}${lateFee ? `<li>${esc(lateFee)}</li>` : ""}</ol>
  <div class="signs">
    <div class="sign">ग्राहक के हस्ताक्षर<br>Customer Signature</div>
    <div class="sign">गारंटर के हस्ताक्षर<br>Guarantor Signature</div>
    <div class="sign">दुकान के हस्ताक्षर<br>Shop Signature</div>
  </div>
  <div class="foot">कृपया सभी विवरण जाँचकर हस्ताक्षर करें। यह अनुमानित EMI कोटेशन है; अंतिम फाइनेंस दुकान की मंजूरी के बाद ही मान्य होगा।</div>
</div>
</body></html>`;
}

/** Creates the A4 PDF and opens the share sheet. Throws if the PDF could not be made. */
export async function shareEmiPdf({ quote, print }) {
  const html = buildEmiPdfHtml({ quote, print });
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone");
  const safe = String(quote.customer.name || "Customer").replace(/[^a-zA-Z0-9_-]/g, "_");
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: `EMI_${quote.quoteId}_${safe}` });
}

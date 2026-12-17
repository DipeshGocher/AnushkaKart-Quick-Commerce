/**
 * Seller signup: what must be filled on each step, and the message shown under an empty / wrong field.
 * Pure functions (no React), so every rule is tested without a screen.
 */

export const mandatory = (label) => `${label} is mandatory. Please fill it.`;

/** Business proof: the seller picks which proof it is, then uploads it (same keys as the server). */
export const BUSINESS_PROOF_TYPES = [
  { value: "trade_license", label: "Trade License" },
  { value: "shop_establishment", label: "Shop & Establishment (Gumasta) License" },
  { value: "udyam", label: "Udyam / MSME Registration" },
  { value: "gst_certificate", label: "GST Registration Certificate" },
  { value: "fssai", label: "FSSAI License" },
  { value: "company_registration", label: "Company / Partnership Registration" },
  { value: "other", label: "Other business proof" },
];

/** The files of step 3. `required: false` = optional. `imageOnly` = a photo (no PDF). */
export const SIGNUP_DOCUMENTS = [
  { id: "sellerPhoto", label: "Seller photo", required: true, imageOnly: true, hint: "Your own photo (JPG, PNG)" },
  { id: "aadhaarFront", label: "Aadhaar Card photo (front)", required: true, hint: "Photo or PDF" },
  { id: "aadhaarBack", label: "Aadhaar Card photo (back)", required: true, hint: "Photo or PDF" },
  { id: "panCard", label: "PAN Card photo", required: true, hint: "Photo or PDF" },
  { id: "shopPhoto", label: "Shop photo", required: true, imageOnly: true, step: 2, hint: "Photo of your shop" },
  { id: "businessProof", label: "Business proof", required: true, hint: "Photo or PDF of the proof you selected" },
  { id: "gstCertificate", label: "GST Certificate", required: false, hint: "Optional. Photo or PDF" },
];

/** the file boxes shown on a step (step 3 unless a box says otherwise) */
export const documentsOfStep = (step) => SIGNUP_DOCUMENTS.filter((d) => (d.step || 3) === step);

export const emptyDocuments = () => Object.fromEntries(SIGNUP_DOCUMENTS.map((d) => [d.id, null]));

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DOCUMENT_TYPES = [...IMAGE_TYPES, "application/pdf"];

/** "" when the chosen file is fine, otherwise the message to show. */
export function validateDocumentFile(docId, file) {
  const doc = SIGNUP_DOCUMENTS.find((d) => d.id === docId);
  if (!doc || !file) return "";
  const type = String(file.type || "").toLowerCase();
  const allowed = doc.imageOnly ? IMAGE_TYPES : DOCUMENT_TYPES;
  if (!allowed.includes(type)) {
    return `${doc.label}: please choose ${doc.imageOnly ? "a photo (JPG, PNG or WEBP)" : "a photo or a PDF"}.`;
  }
  if (Number(file.size) > MAX_DOCUMENT_BYTES) return `${doc.label}: the file must be smaller than 5 MB.`;
  return "";
}

const GST_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const normalizeGst = (v) => String(v == null ? "" : v).replace(/\s+/g, "").toUpperCase();

function gstCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const code = GST_CHARS.indexOf(first14[i]);
    if (code < 0) return null;
    const product = code * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36];
}

/** "" when the GST number is fine, otherwise the message. The same rule as the server. */
export function gstProblem(value) {
  const gst = normalizeGst(value);
  if (!gst) return mandatory("GST number");
  if (gst.length !== 15 || !GST_SHAPE.test(gst)) return "GST number must be 15 characters, like 27AAPFU0939F1ZV.";
  if (gstCheckChar(gst.slice(0, 14)) !== gst[14]) return "This GST number does not look right. Please check it and type it again.";
  return "";
}

/** the shop was pinned on the map (latitude and longitude are numbers) */
export const hasPin = (f = {}) =>
  f.lat !== null && f.lat !== undefined && f.lat !== "" && Number.isFinite(Number(f.lat)) &&
  f.lng !== null && f.lng !== undefined && f.lng !== "" && Number.isFinite(Number(f.lng));

const blank = (v) => !String(v == null ? "" : v).trim();

/**
 * step 1 | 2 | 3, the form values, the chosen files -> { fieldName: message } (empty object = all fine).
 * Empty required fields get "<Field> is mandatory. Please fill it."
 */
export function validateSignupStep(step, formData = {}, documents = {}) {
  const e = {};
  const need = (key, label) => {
    if (blank(formData[key])) e[key] = mandatory(label);
    return !e[key];
  };

  if (step === 1) {
    if (need("name", "Owner name") && String(formData.name).trim().length < 2) e.name = "Owner name needs at least 2 letters.";
    if (need("shopName", "Shop / Business name") && String(formData.shopName).trim().length < 3) e.shopName = "Shop name needs at least 3 characters.";
    if (need("email", "Business email") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(formData.email).trim())) e.email = "Please enter a valid business email address.";
    if (need("phone", "Contact number") && !/^\d{10}$/.test(String(formData.phone).trim())) e.phone = "Enter a valid 10-digit contact number.";
    if (need("password", "Password") && String(formData.password).trim().length < 6) e.password = "Password must be at least 6 characters.";
    if (!Array.isArray(formData.sellingHeaders) || formData.sellingHeaders.length === 0) {
      e.sellingHeaders = "Please select what you will sell. Choose at least one category.";
    }
  }

  if (step === 2) {
    if (!documents.shopPhoto) e.shopPhoto = mandatory("Shop photo");
    if (!hasPin(formData)) e.location = "Shop location on the map is mandatory. Please pin your shop.";
    need("locality", "Locality / Area");
    if (need("pincode", "Pincode") && !/^[1-9]\d{5}$/.test(String(formData.pincode).trim())) e.pincode = "Pincode must be 6 digits.";
    need("city", "City");
    need("state", "State");
    if (need("address", "Full address") && String(formData.address).trim().length < 5) e.address = "Full address needs at least 5 characters.";
  }

  if (step === 3) {
    const g = gstProblem(formData.gstNumber);
    if (g) e.gstNumber = g;
    // in the order they are on the screen
    for (const doc of documentsOfStep(3)) {
      if (doc.id === "businessProof" && blank(formData.businessProofType)) {
        e.businessProofType = "Business proof type is mandatory. Please select it.";
      }
      if (doc.required && !documents[doc.id]) e[doc.id] = mandatory(doc.label);
    }
  }
  return e;
}

/** the first error in the order the fields appear on screen (for the toast) */
export function firstError(errors = {}) {
  const k = Object.keys(errors)[0];
  return k ? errors[k] : "";
}

/** Business proof a seller can choose at signup (key -> text shown to the seller and the admin). */
export const BUSINESS_PROOF_TYPES = {
  trade_license: "Trade License",
  shop_establishment: "Shop & Establishment (Gumasta) License",
  udyam: "Udyam / MSME Registration",
  gst_certificate: "GST Registration Certificate",
  fssai: "FSSAI License",
  company_registration: "Company / Partnership Registration",
  other: "Other business proof",
};

export const businessProofLabel = (key) => BUSINESS_PROOF_TYPES[key] || "";

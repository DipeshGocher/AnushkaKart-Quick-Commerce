/**
 * Parcel weight + box size helpers for the product forms.
 * Weight is saved as text like "500 g" or "1.5 kg" (what the courier booking reads).
 */

const WEIGHT_RE = /^(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|kilograms|g|gm|grams?)$/i;

/** "500g" / "1.5 kg" -> { value: "500", unit: "g" }. Anything unclear -> { value: "", unit: "g" }. */
export function parseWeightInput(text) {
  const m = String(text || "").trim().match(WEIGHT_RE);
  if (!m) return { value: "", unit: "g" };
  return { value: m[1], unit: m[2].toLowerCase().startsWith("k") ? "kg" : "g" };
}

export function composeWeight(value, unit) {
  const v = String(value ?? "").trim();
  return v === "" ? "" : `${v} ${unit === "kg" ? "kg" : "g"}`;
}

const positive = (n) => Number.isFinite(Number(n)) && Number(n) > 0 && String(n).trim() !== "";

/** Error text for the product form, or null when weight and box size are fine. */
export function validateParcel({ weight, length, breadth, height }) {
  const { value, unit } = parseWeightInput(weight);
  if (!(Number(value) > 0)) return "Enter the parcel weight (in g or kg) with the packing.";
  if (!positive(length)) return "Enter the box length in cm.";
  if (!positive(breadth)) return "Enter the box width in cm.";
  if (!positive(height)) return "Enter the box height in cm.";
  // typing mistakes (the server has the same limits)
  const kg = unit === "kg" ? Number(value) : Number(value) / 1000;
  if (kg > 100) return "Weight looks wrong (more than 100 kg). Please check the unit (g or kg).";
  for (const [label, v] of [["length", length], ["width", breadth], ["height", height]]) {
    if (Number(v) > 200) return `Box ${label} looks wrong (more than 200 cm). Please check it.`;
  }
  return null;
}

export const PARCEL_HINT = "Packing ke saath ka weight aur box ka size bharo, courier wahi naapta hai.";

/** Text for the seller when a courier order has products without weight / box size. */
export function parcelWarningText(issues = []) {
  const lines = issues.map((i) => {
    const what = [i.weight && "weight", i.size && "box size"].filter(Boolean).join(" and ");
    return `- ${i.name}: ${what} not filled`;
  });
  return [
    "Parcel weight / box size is missing for this courier order.",
    "The courier will measure the parcel, and a wrong size can bring a weight penalty that is cut from your payout.",
    ...lines,
    "Fix it in Products (Parcel Weight & Box Dimensions).",
  ].join("\n");
}

/* ------------------------------------------------------------------------------------------------
 * Easy parcel form: ready packing sizes, cm / inch, "how much will the courier count", guards.
 * The database always keeps kg (as text like "500 g") and cm: Shiprocket only understands those two.
 * ---------------------------------------------------------------------------------------------- */

/** More than the hard limits is a typing mistake; the warn limits only ask "is this right?" (the server has the same hard limits). */
export const PARCEL_LIMITS = Object.freeze({ maxWeightKg: 100, maxSideCm: 200, warnWeightKg: 30, warnSideCm: 100 });

export const PARCEL_PENALTY_NOTE =
  "Dabbe ke saath tol kar likho. Kam likha to courier ka extra charge aapke payout se katega.";

/** Ready packing sizes (cm). The seller picks the nearest one, then can still change the numbers. */
export const PACKING_PRESETS = Object.freeze([
  { id: "packet", label: "Chhota packet / poly bag", example: "kapde 1-2 piece, chhote pouch", length: 30, breadth: 25, height: 3 },
  { id: "small", label: "Chhota box", example: "phone cover, cosmetics, 1 chhoti cheez", length: 15, breadth: 10, height: 8 },
  { id: "medium", label: "Medium box", example: "jootay ka dabba, 2-3 chhoti chizein", length: 25, breadth: 20, height: 15 },
  { id: "large", label: "Bada box", example: "takiya, kai items", length: 40, breadth: 30, height: 25 },
  { id: "bottle", label: "Bottle / Jar", example: "tel, ghee, sauce", length: 8, breadth: 8, height: 22 },
]);

/** Mobile form: only phone related packing (a seller of phones does not need a big box). */
export const PHONE_PACKING_PRESETS = Object.freeze([
  { id: "cover", label: "Phone cover / chhota accessory", example: "cover, cable, earphone, charger", length: 15, breadth: 10, height: 8 },
  { id: "phone", label: "Phone ka dabba (1 phone)", example: "ek phone box ke saath", length: 18, breadth: 10, height: 7 },
  { id: "phone_plus", label: "Phone + accessories box", example: "phone, charger aur cover saath me", length: 22, breadth: 14, height: 9 },
  { id: "phones2", label: "2 phone / tablet ka box", example: "do phone ya ek chhota tablet", length: 28, breadth: 20, height: 10 },
]);

/** Grocery form: packings of atta, dal, rice, oil, masale, dry fruits (the seller still types the weight). */
export const GROCERY_PACKING_PRESETS = Object.freeze([
  { id: "g_small", label: "Chhota packet / pouch (upto 500 g)", example: "masale, chai patti, dry fruits, chhote pouch", length: 20, breadth: 15, height: 5 },
  { id: "g_1kg", label: "1 kg packet", example: "dal, chawal, cheeni, besan, suji", length: 25, breadth: 18, height: 8 },
  { id: "g_5kg", label: "2 - 5 kg bag", example: "atta, chawal ki bori, bada packet", length: 40, breadth: 28, height: 12 },
  { id: "g_10kg", label: "10 kg bag / bori", example: "10 kg atta, chawal, cheeni", length: 55, breadth: 35, height: 15 },
  { id: "g_oil1", label: "Oil / ghee bottle or pouch (1 L)", example: "tel, ghee, sauce, sharbat", length: 9, breadth: 9, height: 26 },
  { id: "g_jar", label: "Oil / ghee jar or tin (2 - 5 L)", example: "tel ka dabba, ghee ka tin", length: 20, breadth: 15, height: 30 },
  { id: "g_box", label: "Carton (kai items saath me)", example: "masale, dal, tel ka combo", length: 40, breadth: 30, height: 25 },
]);

export const CM_PER_INCH = 2.54;

/** inch -> cm, rounded UP to 1 decimal (a parcel is never declared smaller than it is): 12 in -> 30.5 cm */
export const inchToCm = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  const cm = Math.ceil(n * CM_PER_INCH * 10 - 1e-9) / 10;
  return cm === 0 ? 0 : cm; // never -0
};

/** cm -> inch for showing, 1 decimal: 15 cm -> 5.9 in */
export const cmToInch = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round((n / CM_PER_INCH) * 10) / 10 : NaN;
};

/** The ready packing whose three sizes are exactly what is filled, or null. */
export function matchPreset(f, presets = PACKING_PRESETS) {
  const l = Number(f?.length);
  const b = Number(f?.breadth);
  const h = Number(f?.height);
  return presets.find((p) => p.length === l && p.breadth === b && p.height === h) || null;
}

const toKg = (weight) => {
  const { value, unit } = parseWeightInput(weight);
  const n = Number(value);
  if (!(n > 0)) return null;
  return unit === "kg" ? n : n / 1000;
};
const sideOf = (v) => {
  const n = Number(v);
  return v !== "" && v != null && Number.isFinite(n) && n > 0 ? n : null;
};

/** 0.25 -> "0.25", 1.5 -> "1.5", 12 -> "12" */
export const fmtKg = (n) => String(Math.round(Number(n) * 100) / 100);

/**
 * What the courier will count for this parcel (same rule as the booking: sides rounded up and kept between
 * 5 and 100 cm, the bigger of real and box weight, at least 0.5 kg, counted in 0.5 kg steps). null = not filled yet.
 */
export function parcelSummary(f) {
  const actualKg = toKg(f?.weight);
  const l = sideOf(f?.length);
  const b = sideOf(f?.breadth);
  const h = sideOf(f?.height);
  if (actualKg === null || l === null || b === null || h === null) return null;
  const side = (n) => Math.max(5, Math.min(100, Math.ceil(n - 1e-9)));
  const volumetricKg = (side(l) * side(b) * side(h)) / 5000;
  const billableKg = Math.ceil(Math.max(0.5, actualKg, volumetricKg) * 2 - 1e-9) / 2;
  return { actualKg, volumetricKg, billableKg, volumetricHeavier: volumetricKg > actualKg };
}

const SIDE_NAMES = { length: "Length", breadth: "Width", height: "Height" };

/** Short notes under the preview: [{ level: "warn" | "tip", text }] */
export function parcelAdvice(f) {
  const out = [];
  const kg = toKg(f?.weight);
  if (kg !== null && kg > PARCEL_LIMITS.warnWeightKg) {
    out.push({ level: "warn", text: `Weight ${fmtKg(kg)} kg hai (${PARCEL_LIMITS.warnWeightKg} kg se zyada). Kya aap g ki jagah kg to nahi chun baithe?` });
  }
  for (const key of ["length", "breadth", "height"]) {
    const n = sideOf(f?.[key]);
    if (n !== null && n > PARCEL_LIMITS.warnSideCm) {
      out.push({ level: "warn", text: `${SIDE_NAMES[key]} ${n} cm hai. ${PARCEL_LIMITS.warnSideCm} cm se bada parcel courier se nahi ja sakta.` });
      break;
    }
  }
  const s = parcelSummary(f);
  if (s && s.volumetricKg >= 2 * s.actualKg && s.billableKg - Math.max(0.5, s.actualKg) >= 1) {
    out.push({
      level: "tip",
      text: `Box weight ke hisaab se bada hai: courier ${fmtKg(s.billableKg)} kg ginega (asli weight ${fmtKg(s.actualKg)} kg). Chhote box me pack karoge to delivery sasti padegi.`,
    });
  }
  return out;
}

/** A question to ask before saving when a number looks like a mistake (null = nothing to ask). */
export function parcelConfirmQuestion(f) {
  const kg = toKg(f?.weight);
  if (kg !== null && kg > PARCEL_LIMITS.warnWeightKg) {
    return `Weight ${fmtKg(kg)} kg hai. Kya ye sahi hai? (Kya aap g ki jagah kg to nahi chun baithe?)`;
  }
  for (const key of ["length", "breadth", "height"]) {
    const n = sideOf(f?.[key]);
    if (n !== null && n > PARCEL_LIMITS.warnSideCm) {
      return `${SIDE_NAMES[key]} ${n} cm hai (${PARCEL_LIMITS.warnSideCm} cm se zyada) aur courier itna bada parcel nahi le sakta. Kya ye sahi hai?`;
    }
  }
  return null;
}

/**
 * Before saving: if a number looks like a mistake, ask the seller once. true = go on, false = stay on the form.
 * (A browser question: nothing to install, the same on every screen.)
 */
export function confirmParcelNumbers(fields, ask = (q) => (typeof window !== "undefined" ? window.confirm(q) : true)) {
  const question = parcelConfirmQuestion(fields);
  return question ? Boolean(ask(question)) : true;
}

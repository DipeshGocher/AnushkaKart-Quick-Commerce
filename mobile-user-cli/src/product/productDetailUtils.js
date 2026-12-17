import { RotateCcw, Banknote, ShieldCheck, Award, CheckCircle2, Zap, Truck, Ban, Clock } from "lucide-react-native";

// Helpers of the product page (web ProductDetailSheet.jsx).

// Strip raw RTF codes / HTML tags from the description text that comes from the backend.
export const cleanDescription = (text) => {
  if (!text || typeof text !== "string") return null;
  let out = text;
  if (out.trim().startsWith("{\\rtf") || out.includes("\\par")) {
    out = out
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/\\[a-z]+\d*\s?/gi, "")
      .replace(/[{}]/g, "")
      .replace(/\\'/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (/<[a-z][\s\S]*>/i.test(out)) {
    out = out
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  return out || null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "5 Dec 2026" (same as toLocaleDateString('en-IN', {day:'numeric', month:'short', year:'numeric'}))
export const reviewDate = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export const trustIcon = (name) => {
  switch (String(name || "").toLowerCase()) {
    case "return":
    case "rotateccw":
    case "replacement":
    case "refresh":
      return RotateCcw;
    case "cod":
    case "cash":
    case "banknote":
      return Banknote;
    case "warranty":
    case "shield":
    case "shieldcheck":
      return ShieldCheck;
    case "quality":
    case "award":
      return Award;
    case "check":
    case "checkcircle":
      return CheckCircle2;
    case "delivery":
    case "zap":
    case "express":
      return Zap;
    case "truck":
      return Truck;
    case "ban":
    case "no-return":
      return Ban;
    case "clock":
      return Clock;
    default:
      return ShieldCheck;
  }
};

export function resolveTrustBadges(p) {
  if (Array.isArray(p?.trustBadges) && p.trustBadges.length > 0) return p.trustBadges.slice(0, 3);
  if (Array.isArray(p?.subcategoryId?.trustBadges) && p.subcategoryId.trustBadges.length > 0) return p.subcategoryId.trustBadges.slice(0, 3);
  if (Array.isArray(p?.categoryId?.trustBadges) && p.categoryId.trustBadges.length > 0) return p.categoryId.trustBadges.slice(0, 3);
  if (Array.isArray(p?.headerId?.trustBadges) && p.headerId.trustBadges.length > 0) return p.headerId.trustBadges.slice(0, 3);
  const categoryName = String(p?.subcategoryId?.name || p?.categoryId?.name || p?.headerId?.name || p?.category || "").toLowerCase();
  const catalogType = String(p?.catalogType || p?.headerId?.catalogType || "").toLowerCase();
  if (categoryName.includes("grocery") || categoryName.includes("fruit") || categoryName.includes("vegetable") || categoryName.includes("food") || catalogType === "grocery") {
    return [{ icon: "quality", title: "Quality Assured" }, { icon: "cod", title: "Cash on Delivery" }, { icon: "return", title: "Doorstep Return" }];
  }
  if (categoryName.includes("medicine") || categoryName.includes("pharma") || categoryName.includes("health")) {
    return [{ icon: "warranty", title: "100% Genuine" }, { icon: "cod", title: "Cash on Delivery" }, { icon: "delivery", title: "Express Delivery" }];
  }
  if (categoryName.includes("electronic") || categoryName.includes("mobile") || categoryName.includes("appliance")) {
    return [{ icon: "return", title: "7-Day Replacement" }, { icon: "cod", title: "Cash on Delivery" }, { icon: "warranty", title: "1 Year Warranty" }];
  }
  return [{ icon: "return", title: "7-Day Return" }, { icon: "cod", title: "Cash on Delivery" }, { icon: "warranty", title: "1 Year Warranty details" }];
}

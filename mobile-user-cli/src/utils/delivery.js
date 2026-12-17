import { useEffect, useMemo, useState } from "react";
import { customerApi } from "../api/customerApi";
import { useLocation } from "../location/LocationContext";

// Ported from frontend/src/modules/customer/services/deliveryService.js + deliveryCache.js + useDeliveryEligibility.js.
// The web `window.location` check (step 4) has no equivalent in the app and is left out.

let cachedLocalPincodes = new Set();
let isPincodesLoaded = false;
let lastFetchedAt = 0;
let fetchPromise = null;
const listeners = new Set();

export async function loadLocalPincodes(forceRefresh = false) {
  const now = Date.now();
  if (isPincodesLoaded && !forceRefresh && now - lastFetchedAt < 60000) return cachedLocalPincodes;
  if (fetchPromise && !forceRefresh) return fetchPromise;
  fetchPromise = customerApi
    .getLocalPincodes()
    .then((res) => {
      const list = res?.data?.result?.localPincodes;
      if (Array.isArray(list)) cachedLocalPincodes = new Set(list.map((p) => String(p).trim()));
      isPincodesLoaded = true;
      lastFetchedAt = Date.now();
      listeners.forEach((fn) => fn());
      return cachedLocalPincodes;
    })
    .catch(() => cachedLocalPincodes)
    .finally(() => {
      fetchPromise = null;
    });
  return fetchPromise;
}

export function isPincodeLocalSync(pincode) {
  if (!pincode) return false;
  return cachedLocalPincodes.has(String(pincode).trim());
}

export const categoryDeliveryModeCache = new Map();
export function registerCategoriesDeliveryModes(categories) {
  if (!Array.isArray(categories)) return;
  for (const cat of categories) {
    if (!cat) continue;
    const mode = cat.deliveryMode === "quick_only" || cat.deliveryMode === "both" ? cat.deliveryMode : null;
    if (mode) {
      if (cat._id) categoryDeliveryModeCache.set(String(cat._id).toLowerCase(), mode);
      if (cat.id) categoryDeliveryModeCache.set(String(cat.id).toLowerCase(), mode);
      if (cat.slug) categoryDeliveryModeCache.set(String(cat.slug).toLowerCase(), mode);
    }
    if (Array.isArray(cat.children)) registerCategoriesDeliveryModes(cat.children);
  }
}

export function resolveProductDeliveryMode(product) {
  if (!product) return "both";
  const pMode = product.deliveryMode;
  if (pMode === "quick_only" || pMode === "both") return pMode;

  const candidateObjects = [product.headerId, product.header, product.headerCategory, product.categoryId, product.category, product.subcategoryId, product.subcategory];
  for (const cat of candidateObjects) {
    if (cat && typeof cat === "object" && (cat.deliveryMode === "quick_only" || cat.deliveryMode === "both")) return cat.deliveryMode;
  }
  const candidateIds = [
    product.headerId?._id || product.headerId,
    product.categoryId?._id || product.categoryId,
    product.subcategoryId?._id || product.subcategoryId,
    product.header?._id || product.header?.id,
  ];
  for (const id of candidateIds) {
    if (id && (typeof id === "string" || typeof id === "number")) {
      const cached = categoryDeliveryModeCache.get(String(id).toLowerCase());
      if (cached === "quick_only" || cached === "both") return cached;
    }
  }
  for (const cat of candidateObjects) {
    if (cat && typeof cat === "object") {
      const slug = String(cat.slug || "").toLowerCase();
      const name = String(cat.name || "").toLowerCase();
      if (slug === "grocery" || slug === "kirana" || slug === "fresh" || name.includes("grocery") || name.includes("kirana") || name.includes("fresh")) return "quick_only";
    }
  }
  const textToCheck = [
    product.name,
    product.brand,
    product.headerId?.name,
    product.headerId?.slug,
    product.categoryId?.name,
    product.categoryId?.slug,
    product.subcategoryId?.name,
    typeof product.headerId === "string" ? product.headerId : "",
    typeof product.category === "string" ? product.category : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const perishableKeywords = [
    "grocery", "kirana", "milk", "doodh", "paneer", "dahi", "curd", "vegetable", "sabzi", "fruits", "bread", "dairy", "butter", "egg", "meat",
    "chicken", "oil", "flour", "atta", "rice", "dal", "sugar", "salt", "masala", "spices", "tea", "chai", "coffee", "biscuit", "namkeen", "snack",
  ];
  if (perishableKeywords.some((kw) => textToCheck.includes(kw))) return "quick_only";
  return "both";
}

export function evaluateProductDelivery(product, customerPincode) {
  const cleanCustomerPincode = customerPincode ? String(customerPincode).trim() : "";
  const isCustomerLocal = Boolean(cleanCustomerPincode && isPincodeLocalSync(cleanCustomerPincode));
  const sellerPincode = String(product?.sellerId?.pincode || "").trim();
  const isSellerLocal = Boolean(sellerPincode && isPincodeLocalSync(sellerPincode));
  const deliveryMode = resolveProductDeliveryMode(product);
  const createBadge = (type, label) => ({ type, label, toString: () => label });

  if (deliveryMode === "quick_only") {
    if (isCustomerLocal && isSellerLocal) {
      return { isDeliverable: true, canAddToCart: true, deliveryMode: "quick_only", fulfillmentType: "LOCAL_RIDERS", badge: null, deliveryEstimate: "15-20 mins", isCustomerLocal: true, isSellerLocal: true, warning: null };
    }
    if (!cleanCustomerPincode) {
      return { isDeliverable: false, canAddToCart: false, deliveryMode: "quick_only", fulfillmentType: null, badge: null, deliveryEstimate: null, isCustomerLocal: false, isSellerLocal, warning: "Please select a delivery location to check availability" };
    }
    if (!isCustomerLocal) {
      return {
        isDeliverable: false, canAddToCart: false, deliveryMode: "quick_only", fulfillmentType: null, badge: createBadge("unserviceable", "❌ OUT OF ZONE"), deliveryEstimate: null, isCustomerLocal: false, isSellerLocal,
        warning: `Quick delivery is not available at pincode ${cleanCustomerPincode}. Fresh grocery items are only delivered in local areas.`,
      };
    }
    return {
      isDeliverable: false, canAddToCart: false, deliveryMode: "quick_only", fulfillmentType: null, badge: createBadge("unserviceable", "❌ OUT OF ZONE"), deliveryEstimate: null, isCustomerLocal: true, isSellerLocal: false,
      warning: "This grocery item is stocked outside the local delivery zone and cannot be delivered.",
    };
  }
  if (isCustomerLocal && isSellerLocal) {
    return { isDeliverable: true, canAddToCart: true, deliveryMode: "both", fulfillmentType: "LOCAL_RIDERS", badge: null, deliveryEstimate: "15-20 mins", isCustomerLocal: true, isSellerLocal: true, warning: null };
  }
  return { isDeliverable: true, canAddToCart: true, deliveryMode: "both", fulfillmentType: "SHIPROCKET", badge: null, deliveryEstimate: "3-4 business days", isCustomerLocal, isSellerLocal, warning: null };
}

export function addBusinessDays(startDate = new Date(), businessDays = 4) {
  const date = new Date(startDate);
  if (Number.isNaN(date.getTime())) return new Date();
  let added = 0;
  while (added < businessDays) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0) added++;
  }
  return date;
}

export function formatDeliveryDate(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`;
}

export function getCourierDeliveryDateText(baseDate = new Date(), businessDays = 4) {
  return formatDeliveryDate(addBusinessDays(baseDate, businessDays));
}

export function resolveItemDeliveryInfo(item, { itemDecision = null, previewItem = null, destinationPincode = "", defaultFulfillment = "LOCAL", baseDate = new Date() } = {}) {
  const fulfillmentType =
    itemDecision?.fulfillmentType ||
    previewItem?.itemFulfillmentType ||
    item?.fulfillmentType ||
    (destinationPincode ? evaluateProductDelivery(item, destinationPincode)?.fulfillmentType : null) ||
    defaultFulfillment;
  const isQuick = fulfillmentType === "LOCAL" || fulfillmentType === "LOCAL_RIDERS" || fulfillmentType === "quick_only";
  if (isQuick) {
    const rawEstimate =
      itemDecision?.deliveryEstimate ||
      previewItem?.itemDeliveryEstimate ||
      (destinationPincode ? evaluateProductDelivery(item, destinationPincode)?.deliveryEstimate : null) ||
      "20-25 mins";
    let estimateText = "20-25 mins";
    if (typeof rawEstimate === "string" && (rawEstimate.toLowerCase().includes("min") || rawEstimate.toLowerCase().includes("m"))) estimateText = rawEstimate;
    return { isQuick: true, fulfillmentType: "LOCAL_RIDERS", estimateText, badgeText: "Quick Commerce", fullText: `Delivery in ${estimateText}` };
  }
  let courierDate = "";
  if (itemDecision?.etd || previewItem?.etd) courierDate = itemDecision?.etd || previewItem?.etd;
  if (!courierDate) courierDate = getCourierDeliveryDateText(baseDate, 4);
  return { isQuick: false, fulfillmentType: "SHIPROCKET", estimateText: courierDate, badgeText: "Standard Courier", fullText: `Delivery by ${courierDate}` };
}

// Hook: re-evaluates when the local pincode list arrives or the customer changes the address.
export function useDeliveryEligibility(product) {
  const { currentLocation } = useLocation();
  const [version, setVersion] = useState(isPincodesLoaded ? 1 : 0);
  useEffect(() => {
    const fn = () => setVersion((v) => v + 1);
    listeners.add(fn);
    loadLocalPincodes(); // cached for 60 s and shared by all cards (one request)
    return () => {
      listeners.delete(fn);
    };
  }, []);
  const customerPincode = currentLocation?.pincode ? String(currentLocation.pincode).trim() : "";
  const evaluation = useMemo(() => evaluateProductDelivery(product, customerPincode), [product, customerPincode, version]);
  return { ...evaluation, customerPincode };
}

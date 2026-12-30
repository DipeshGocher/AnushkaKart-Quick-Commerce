import Order from "../../models/order.js";
import Customer from "../../models/customer.js";
import Product from "../../models/product.js";
import Seller from "../../models/seller.js";
import mongoose from "mongoose";
import axios from "axios";
import crypto from "node:crypto";
import { WORKFLOW_STATUS, isAwaitingConfirmation, CONFIRM_FIRST_MESSAGE } from "../../constants/orderWorkflow.js";
import { emitOrderStatusUpdate } from "../orderSocketEmitter.js";
import { applyDeliveredSettlement } from "../orderSettlement.js";
import { applyWeightDiscrepancyToSeller } from "../finance/weightDiscrepancyService.js";
import { extractFreight } from "../../utils/freight.js";
import { compensateOrderCancellation } from "../orderCompensation.js";
import { emitNotificationEvent } from "../../modules/notifications/notification.emitter.js";
import { NOTIFICATION_EVENTS } from "../../modules/notifications/notification.constants.js";
import { invalidate, buildKey } from "../cacheService.js";
import { parseWeightKg } from "../../utils/parcelCheck.js";
import { codAdvanceAmount, codCashDue, isCodAdvancePending } from "../../utils/codAdvance.js";
import {
  normalizeShipmentStatus,
  outOfOrderReason,
  isInTransitStatus,
  isPickupScheduledStatus,
  isCancelledStatus,
  isRtoStatus,
  isRtoDeliveredStatus,
  assertShipmentCancellable,
} from "./shipmentStatus.js";

const SHIPROCKET_BASE_URL = "https://apiv2.shiprocket.in/v1/external";

function isValidShipmentId(id) {
  const value = String(id ?? "").trim();
  return Boolean(value && value !== "undefined" && value !== "null");
}

let cachedToken = null;
let tokenExpiry = 0;
let cachedCredentialFingerprint = null;

async function invalidateCustomerOrdersCache(customerId) {
  if (!customerId) return;
  try {
    const cid = customerId?._id ? customerId._id.toString() : customerId.toString();
    await invalidate(buildKey("orders", "customer", `${cid}:*`));
  } catch (err) {
    // Non-fatal cache invalidation error
  }
}

/**
 * Returns true if real Shiprocket credentials are provided in the environment.
 */
export function isShiprocketConfigured() {
  return Boolean(
    process.env.SHIPROCKET_EMAIL &&
    process.env.SHIPROCKET_PASSWORD
  );
}

/**
 * Courier TEST MODE. Without Shiprocket credentials the system can pretend to book couriers (fake AWB,
 * courier, tracking) so the whole order / return / money flow can be tested without a Shiprocket account.
 * It is always allowed outside production. On a production server it is allowed ONLY when the server's
 * .env has SHIPROCKET_SIMULATION=true (for a client's test period); it is never used when real
 * credentials are present, so turning it on can not fake a real booking.
 */
export function isShiprocketSimulationAllowed() {
  return process.env.NODE_ENV !== "production" || String(process.env.SHIPROCKET_SIMULATION || "").trim().toLowerCase() === "true";
}

if (process.env.NODE_ENV === "production" && isShiprocketSimulationAllowed() && !isShiprocketConfigured()) {
  console.warn("[Shiprocket] SIMULATION MODE IS ON in production: courier bookings are FAKE. Remove SHIPROCKET_SIMULATION from .env before real customers order.");
}

/** true when courier bookings are currently being simulated (no credentials + simulation allowed) */
export function isShiprocketSimulated() {
  return !isShiprocketConfigured() && isShiprocketSimulationAllowed();
}

/**
 * Authenticates with Shiprocket or returns cached JWT token.
 */
export async function getShiprocketAuthToken() {
  const now = Date.now();
  const email = process.env.SHIPROCKET_EMAIL;
  const password = process.env.SHIPROCKET_PASSWORD;
  const credentialFingerprint = email && password
    ? crypto.createHash("sha256").update(`${email}:${password}`).digest("hex")
    : "local-simulation";
  if (cachedToken && tokenExpiry > now && cachedCredentialFingerprint === credentialFingerprint) {
    return cachedToken;
  }

  if (!email || !password) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket API credentials are not configured");
      err.statusCode = 503;
      throw err;
    }
    // Simulated token for local offline development
    cachedToken = `mock_shiprocket_jwt_${Date.now()}`;
    tokenExpiry = now + 9 * 24 * 60 * 60 * 1000;
    cachedCredentialFingerprint = credentialFingerprint;
    return cachedToken;
  }

  try {
    const res = await axios.post(`${SHIPROCKET_BASE_URL}/auth/login`, {
      email,
      password,
    }, { timeout: 15000 });

    if (res.data?.token) {
      cachedToken = res.data.token;
      tokenExpiry = now + 9 * 24 * 60 * 60 * 1000; // valid ~10 days
      cachedCredentialFingerprint = credentialFingerprint;
      return cachedToken;
    }
    throw new Error("Shiprocket auth did not return a token");
  } catch (error) {
    console.error("[Shiprocket Auth Error]:", error.response?.data || error.message);
    throw new Error(`Shiprocket Authentication Failed: ${error.response?.data?.message || error.message}`);
  }
}

/**
 * Automatically creates or updates seller pickup location in Shiprocket.
 * Endpoint: POST /settings/company/addpickup
 */
export async function syncSellerPickupLocationToShiprocket(seller) {
  if (!seller) return null;

  const rawPincode = String(seller.pincode || seller.pickupAddress?.pincode || "").trim();
  if (!/^[1-9][0-9]{5}$/.test(rawPincode)) {
    return { success: false, reason: "INVALID_PINCODE", message: "A valid 6-digit Indian pincode is required." };
  }
  const address = seller.address || seller.pickupAddress?.address;
  const city = seller.city || seller.pickupAddress?.city;
  const state = seller.state || seller.pickupAddress?.state;
  const locality = seller.locality || seller.pickupAddress?.locality || "";
  if (!address || !city || !state) {
    return { success: false, reason: "INCOMPLETE_ADDRESS", message: "Complete address, city, and state are required." };
  }

  const sellerKey = String(seller._id || seller.id || "seller").slice(-8);
  const locationNickname = `Seller_${sellerKey}`;

  if (!isShiprocketConfigured()) {
    seller.shiprocketPickupLocation = locationNickname;
    seller.shiprocketPickupStatus = "mock";
    return {
      success: true,
      mode: "MOCK",
      pickup_location: locationNickname,
      message: "Mock pickup location registered for local development",
    };
  }

  try {
    const token = await getShiprocketAuthToken();
    const payload = {
      pickup_location: locationNickname,
      name: String(seller.name || seller.shopName || "Seller Partner").slice(0, 30),
      email: String(seller.email || process.env.SHIPROCKET_CONTACT_EMAIL || "seller@store.com").trim(),
      phone: String(seller.phone || "").replace(/\D/g, "").slice(-10),
      address: String(address).slice(0, 80),
      address_2: String(locality || "").slice(0, 80),
      city: String(city).slice(0, 30),
      state: String(state).slice(0, 30),
      country: "India",
      pin_code: Number(rawPincode),
    };

    const res = await axios.post(`${SHIPROCKET_BASE_URL}/settings/company/addpickup`, payload, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });

    seller.shiprocketPickupLocation = locationNickname;
    seller.shiprocketPickupStatus = "verified";
    return {
      success: true,
      mode: "LIVE",
      pickup_location: locationNickname,
      response: res.data,
    };
  } catch (err) {
    const errMsg = String(err.response?.data?.message || err.message || "");
    if (/already\s+exists/i.test(errMsg)) {
      seller.shiprocketPickupLocation = locationNickname;
      seller.shiprocketPickupStatus = "verified";
      return {
        success: true,
        mode: "LIVE",
        pickup_location: locationNickname,
        alreadyExists: true,
      };
    }
    console.warn("[Shiprocket] Add pickup location API warning:", err.response?.data || err.message);
    seller.shiprocketPickupLocation = locationNickname;
    seller.shiprocketPickupStatus = "pending";
    return {
      success: false,
      pickup_location: locationNickname,
      error: errMsg,
    };
  }
}

/**
 * Calculates live dynamic courier rate between seller and customer.
 * Endpoint: GET /courier/serviceability/
 */
export async function calculateShiprocketLiveRate({
  pickupPincode,
  deliveryPincode,
  weight = 0.5,
  length = 10,
  breadth = 10,
  height = 10,
  cod = 0,
  // Also ask what Shiprocket adds for Cash on Delivery on this exact parcel (the checkout shows it as "COD fee").
  includeCodFee = false,
} = {}) {
  const normPickup = String(pickupPincode || "").trim();
  const normDrop = String(deliveryPincode || "").trim();
  const normWeight = Math.max(0.1, Number(weight || 0.5));
  const normLength = Math.max(5, Number(length || 10));
  const normBreadth = Math.max(5, Number(breadth || 10));
  const normHeight = Math.max(5, Number(height || 10));

  // Volumetric weight calculation: (L x B x H) / 5000
  const volumetricWeight = (normLength * normBreadth * normHeight) / 5000;
  const billableWeight = Math.max(normWeight, volumetricWeight);

  // Dynamic weight-based fallback
  const computeFallbackRate = () => {
    const baseFee = Number(process.env.SHIPROCKET_DELIVERY_CHARGE || 99);
    const extraWeight = Math.max(0, billableWeight - 0.5);
    const extraBlocks = Math.ceil(extraWeight / 0.5);
    const extraFee = extraBlocks * 25;
    const fallbackCodFee = Number(process.env.SHIPROCKET_COD_FEE);
    return {
      success: true,
      rate: Math.round(baseFee + extraFee),
      courierName: "Standard Courier (Surface)",
      etd: "3-4 business days",
      billableWeightKg: Math.round(billableWeight * 100) / 100,
      mode: "FALLBACK_DYNAMIC_WEIGHT",
      // no live answer from Shiprocket: the COD fee is unknown (0 unless SHIPROCKET_COD_FEE is set)
      codFee: Number.isFinite(fallbackCodFee) && fallbackCodFee > 0 ? Math.round(fallbackCodFee) : 0,
      codServiceable: null,
    };
  };

  if (!normPickup || !normDrop || !/^[1-9][0-9]{5}$/.test(normDrop)) {
    return computeFallbackRate();
  }

  if (!isShiprocketConfigured()) {
    return computeFallbackRate();
  }

  try {
    const token = await getShiprocketAuthToken();
    const fetchCouriers = async (codFlag) => {
      const res = await axios.get(`${SHIPROCKET_BASE_URL}/courier/serviceability/`, {
        headers: { Authorization: `Bearer ${token}` },
        params: {
          pickup_postcode: normPickup,
          delivery_postcode: normDrop,
          weight: Math.round(billableWeight * 1000) / 1000,
          cod: codFlag ? 1 : 0,
          length: normLength,
          breadth: normBreadth,
          height: normHeight,
        },
        timeout: 12000,
      });
      const list = res.data?.data?.available_courier_companies;
      return Array.isArray(list) ? list : [];
    };
    const cheapestOf = (list) => [...list].sort((a, b) => Number(a.rate || 9999) - Number(b.rate || 9999))[0];

    // base list: the fee on the basis asked for; cod list: the same parcel as Cash on Delivery
    const [courierList, codList] = await Promise.all([
      fetchCouriers(cod),
      includeCodFee ? fetchCouriers(1).catch(() => null) : Promise.resolve(null),
    ]);
    if (courierList.length > 0) {
      // Pick cheapest reliable courier
      const best = cheapestOf(courierList);
      // couriers that say they cannot take COD do not count for the COD price
      const codCapable = Array.isArray(codList) ? codList.filter((c) => !(c.cod === 0 || c.cod === "0")) : null;
      const codServiceable = codCapable ? codCapable.length > 0 : null;
      const codFee = codCapable && codCapable.length > 0
        ? Math.max(0, Math.ceil(Number(cheapestOf(codCapable).rate)) - Math.ceil(Number(best.rate)))
        : 0;
      return {
        success: true,
        rate: Math.ceil(Number(best.rate)),
        courierName: best.courier_name || "Shiprocket Express",
        etd: best.etd ? `${best.etd} days` : (best.estimated_delivery_days ? `${best.estimated_delivery_days} days` : "3-4 days"),
        courierCompanyId: best.courier_company_id,
        billableWeightKg: Math.round(billableWeight * 100) / 100,
        mode: "LIVE_SHIPROCKET",
        codFee,
        codServiceable,
      };
    }

    return computeFallbackRate();
  } catch (error) {
    console.warn("[Shiprocket Serviceability Rate API Warning]:", error.response?.data || error.message);
    return computeFallbackRate();
  }
}

/**
 * The courier the customer's checkout fee is based on: the cheapest one Shiprocket offers for this exact
 * pickup pincode, delivery pincode, weight, box size and COD flag (same call the checkout makes).
 * Returns { courierId, courierName, rate } or null when Shiprocket gave no live answer (never the flat fallback).
 */
async function pickQuotedCourier(params) {
  try {
    const quote = await calculateShiprocketLiveRate(params);
    if (quote?.mode === "LIVE_SHIPROCKET" && quote.courierCompanyId) {
      return { courierId: String(quote.courierCompanyId), courierName: quote.courierName, rate: quote.rate };
    }
  } catch (err) {
    console.warn("[Shiprocket] Could not look up the quoted courier:", err.message);
  }
  return null;
}

/**
 * Assigns the AWB, asking for the courier the customer's fee was quoted for. Without this Shiprocket picks
 * its own default courier (often a dearer one), so the wallet is charged more than the customer paid.
 * If that courier cannot take the parcel right now, Shiprocket chooses (a booking beats a perfect price).
 */
async function postAssignAwb(token, shipmentId, courierId, timeout = 15000) {
  const url = `${SHIPROCKET_BASE_URL}/courier/assign/awb`;
  const headers = { Authorization: `Bearer ${token}` };
  if (courierId) {
    try {
      const res = await axios.post(url, { shipment_id: shipmentId, courier_id: Number(courierId) || courierId }, { headers, timeout });
      if (res.data?.response?.data?.awb_code) return res;
      console.warn("[Shiprocket] Quoted courier could not be assigned, letting Shiprocket choose:", res.data?.message || res.data?.awb_assign_error || "no AWB");
    } catch (err) {
      console.warn("[Shiprocket] Quoted courier was refused, letting Shiprocket choose:", err.response?.data?.message || err.message);
    }
  }
  return axios.post(url, { shipment_id: shipmentId }, { headers, timeout });
}

/**
 * Creates an adhoc order in Shiprocket and assigns AWB.
 * @param {string|object} orderParam Order document or Order ID
 */
export async function processShiprocketOrder(orderParam) {
  let order = typeof orderParam === "object" ? orderParam : await Order.findOne({ orderId: orderParam });
  if (!order && typeof orderParam === "string") {
    order = await Order.findById(orderParam);
  }
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  if (order.fulfillmentType !== "SHIPROCKET") {
    const err = new Error("This order is assigned to local delivery, not Shiprocket");
    err.statusCode = 400;
    throw err;
  }
  if (order.status === "cancelled" || (order.paymentMode === "ONLINE" && order.paymentStatus !== "PAID") || isCodAdvancePending(order)) {
    const err = new Error("Courier shipment requires an active order with completed online payment");
    err.statusCode = 409;
    throw err;
  }
  // A courier can only be booked for a CONFIRMED order. (This used to confirm a pending order silently, which skipped
  // the seller's confirmation and the UPI payment check.)
  if (isAwaitingConfirmation(order)) {
    const err = new Error(CONFIRM_FIRST_MESSAGE);
    err.statusCode = 409;
    throw err;
  }
  if (isValidShipmentId(order.shiprocket?.shipmentId)) {
    return { success: true, mode: "EXISTING", message: "Shiprocket shipment already exists", shipment: order.shiprocket };
  }
  if (!order.address?.pincode || !order.address?.phone || !order.address?.address || !order.address?.city || !order.address?.state) {
    const err = new Error("A complete delivery address and phone are required before creating a courier shipment");
    err.statusCode = 400;
    throw err;
  }

  // Check if real credentials exist
  if (!isShiprocketConfigured()) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket API credentials are not configured; courier booking is unavailable");
      err.statusCode = 503;
      throw err;
    }
    // Generate realistic simulated shipment for local environment
    const randomSuffix = Math.floor(10000000 + Math.random() * 90000000);
    const mockAwb = `SR${randomSuffix}IN`;
    const mockShipmentId = `SHP_${Date.now()}`;
    const mockCouriers = ["Delhivery Surface", "Blue Dart Express", "DTDC Standard", "Shadowfax Courier"];
    const chosenCourier = mockCouriers[Math.floor(Math.random() * mockCouriers.length)];

    order.shiprocket = {
      simulated: true,
      shipmentId: mockShipmentId,
      shiprocketOrderId: `SRO_${Date.now()}`,
      awb: mockAwb,
      courierName: chosenCourier,
      courierId: "1",
      labelUrl: `https://shiprocket.co/tracking/${mockAwb}`,
      currentStatus: "AWB_ASSIGNED",
      currentStatusCode: 1,
      etd: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      trackingUrl: `https://shiprocket.co/tracking/${mockAwb}`,
      lastEventAt: new Date(),
      history: [
        {
          status: "AWB_ASSIGNED",
          location: order.address?.city || "Indore Hub",
          timestamp: new Date(),
          remarks: `Simulated local mode: AWB ${mockAwb} generated via ${chosenCourier}.`,
          source: "system",
        },
      ],
    };

    order.status = "confirmed";
    order.orderStatus = "confirmed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.SELLER_ACCEPTED;
    }
    await order.save();

    emitOrderStatusUpdate(
      order.orderId,
      {
        workflowStatus: order.workflowStatus,
        status: order.status,
        shiprocket: order.shiprocket,
      },
      order.customer?._id || order.customer,
    );

    await invalidateCustomerOrdersCache(order.customer);

    return {
      success: true,
      mode: "SIMULATED",
      message: "Shiprocket shipment created and AWB generated (Local Dev Mode)",
      shipment: order.shiprocket,
    };
  }

  // LIVE SHIPROCKET FLOW
  const token = await getShiprocketAuthToken();
  const orderDate = new Date(order.createdAt || Date.now()).toISOString().replace("T", " ").slice(0, 16);
  const customer = order.customer?.email
    ? order.customer
    : await Customer.findById(order.customer?._id || order.customer).select("email").lean();
  const billingEmail = customer?.email || process.env.SHIPROCKET_CONTACT_EMAIL?.trim();
  if (!billingEmail) {
    const err = new Error("Customer email or SHIPROCKET_CONTACT_EMAIL is required for courier booking");
    err.statusCode = 400;
    throw err;
  }
  const billingPhone = String(order.address.phone).replace(/\D/g, "").slice(-10);
  if (!/^\d{10}$/.test(billingPhone)) {
    const err = new Error("A valid 10-digit customer phone is required for courier booking");
    err.statusCode = 400;
    throw err;
  }

  let pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION || "Primary";
  let pickupPincode = process.env.SHIPROCKET_DEFAULT_PICKUP_PINCODE || "";
  if (order.seller) {
    let sellerDoc = null;
    try {
      sellerDoc = await Seller.findById(order.seller)
        .select("name shopName email phone address locality pincode city state shiprocketPickupLocation shiprocketPickupStatus")
        .lean();
    } catch (err) {
      console.warn("[Shiprocket] Error fetching seller for pickup location:", err.message);
    }

    if (sellerDoc) {
      if (sellerDoc.pincode) pickupPincode = String(sellerDoc.pincode);
      const hasVerifiedPickup =
        Boolean(sellerDoc.shiprocketPickupLocation) &&
        sellerDoc.shiprocketPickupStatus === "verified";
      if (hasVerifiedPickup) {
        pickupLocation = sellerDoc.shiprocketPickupLocation;
      } else {
        const syncRes = await syncSellerPickupLocationToShiprocket(sellerDoc);
        if (syncRes?.success && syncRes.pickup_location) {
          pickupLocation = syncRes.pickup_location;
          await Seller.updateOne?.(
            { _id: sellerDoc._id || order.seller },
            {
              $set: {
                shiprocketPickupLocation: syncRes.pickup_location,
                shiprocketPickupStatus: "verified",
              },
            },
          )?.catch(() => {});
        } else if (syncRes && !syncRes.reason && syncRes.error) {
          const err = new Error(`Seller pickup address sync failed on Shiprocket: ${syncRes.error}`);
          err.statusCode = 400;
          throw err;
        } else if (sellerDoc.shiprocketPickupLocation && sellerDoc.shiprocketPickupStatus !== "mock") {
          pickupLocation = sellerDoc.shiprocketPickupLocation;
        }
      }
    }
  }

  const productIds = (order.items || []).map((item) => item.product).filter(Boolean);
  const productDocs = productIds.length
    ? await Product.find({ _id: { $in: productIds } }).select("_id weight sku length breadth height").lean()
    : [];
  const productsById = new Map(productDocs.map((product) => [String(product._id), product]));
  const defaultItemWeightKg = Number(process.env.SHIPROCKET_DEFAULT_ITEM_WEIGHT_KG || 0.5);
  const itemWeightKg = (product) => {
    return parseWeightKg(product?.weight) ?? defaultItemWeightKg;
  };

  let maxLength = 10;
  let maxBreadth = 10;
  let totalHeight = 0;
  for (const it of (order.items || [])) {
    const p = productsById.get(String(it.product));
    const qty = Number(it.quantity || 1);
    const pL = Number(p?.length || 10);
    const pB = Number(p?.breadth || 10);
    const pH = Number(p?.height || 10);
    if (pL > maxLength) maxLength = pL;
    if (pB > maxBreadth) maxBreadth = pB;
    totalHeight += pH * qty;
  }
  // rounded UP: a parcel declared smaller than it is would bring a weight charge
  const ceilCm = (n) => Math.ceil(Number(n) - 1e-9);
  const finalLength = Math.max(5, Math.min(100, ceilCm(maxLength)));
  const finalBreadth = Math.max(5, Math.min(100, ceilCm(maxBreadth)));
  const finalHeight = Math.max(5, Math.min(100, ceilCm(totalHeight || 10)));

  const totalWeightKg = Math.max(0.5, (order.items || []).reduce((total, item) =>
    total + itemWeightKg(productsById.get(String(item.product))) * Number(item.quantity || 1), 0));
  const itemSubtotal = (order.items || []).reduce((total, item) =>
    total + Number(item.price || 0) * Number(item.quantity || 1), 0);
  const subtotal = Number(order.paymentBreakdown?.productSubtotal ?? order.pricing?.subtotal ?? itemSubtotal);
  const deliveryFee = Number(order.paymentBreakdown?.deliveryFeeCharged || 0);
  // the COD fee is part of what the courier collects from the customer, so it goes in with the other charges
  const additionalCharges = Number(order.paymentBreakdown?.handlingFeeCharged || 0)
    + Number(order.paymentBreakdown?.taxTotal || 0)
    + Number(order.paymentBreakdown?.codFeeCharged || 0);
  const totalDiscount = Number(order.paymentBreakdown?.discountTotal || 0)
    + Number(order.paymentBreakdown?.walletAmount || 0);
  if (!Number.isFinite(subtotal) || subtotal <= 0 || !Number.isFinite(totalWeightKg)) {
    const err = new Error("Valid product prices and package weight are required for courier booking");
    err.statusCode = 400;
    throw err;
  }

  const orderItems = (order.items || []).map((it, idx) => ({
    name: it.name || `Product Item #${idx + 1}`,
    sku: String(productsById.get(String(it.product))?.sku || it.product || it._id || `SKU-${idx}`),
    units: Number(it.quantity || 1),
    selling_price: Number(it.price || 1),
    discount: 0,
    tax: 0,
  }));

  // The courier collects only what is still due: a COD advance already paid online is taken off the COD
  // amount (Shiprocket has no field for it, so it goes in with the discount).
  const cashAtDoor = order.paymentMode === "COD" && !(codAdvanceAmount(order) > 0 && codCashDue(order) === 0);
  const advancePaid = cashAtDoor ? codAdvanceAmount(order) : 0;

  const payload = {
    order_id: order.orderId,
    order_date: orderDate,
    pickup_location: pickupLocation,
    billing_customer_name: order.address?.name || "Customer",
    billing_last_name: "",
    billing_address: order.address.address,
    billing_city: order.address.city,
    billing_pincode: order.address.pincode,
    billing_state: order.address.state,
    billing_country: "India",
    billing_email: billingEmail,
    billing_phone: billingPhone,
    shipping_is_billing: true,
    order_items: orderItems,
    payment_method: cashAtDoor ? "COD" : "Prepaid",
    sub_total: subtotal,
    shipping_charges: deliveryFee,
    transaction_charges: additionalCharges,
    total_discount: totalDiscount + advancePaid,
    length: finalLength,
    breadth: finalBreadth,
    height: finalHeight,
    weight: Math.round(totalWeightKg * 1000) / 1000,
  };

  // Book the same courier the checkout fee was quoted for (see postAssignAwb).
  const quotedCourier = await pickQuotedCourier({
    pickupPincode,
    deliveryPincode: order.address.pincode,
    weight: payload.weight,
    length: finalLength,
    breadth: finalBreadth,
    height: finalHeight,
    cod: cashAtDoor ? 1 : 0,
  });

  try {
    const createRes = await axios.post(`${SHIPROCKET_BASE_URL}/orders/create/adhoc`, payload, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 20000,
    });

    const srData = createRes.data || {};
    const shipmentId = srData.shipment_id ?? srData.payload?.shipment_id ?? srData.data?.shipment_id;
    const shiprocketOrderId = srData.order_id ?? srData.payload?.order_id ?? srData.data?.order_id;
    if (!isValidShipmentId(shipmentId) || !isValidShipmentId(shiprocketOrderId)) {
      const detail = srData.message || srData.errors || srData;
      const msg = typeof detail === "object" ? JSON.stringify(detail) : String(detail || "Shiprocket did not return a shipment_id");
      throw new Error(msg);
    }

    // Try to auto-generate AWB
    let awbCode = null;
    let courierName = null;
    let freightCharge = null;
    let assignedCourierId = null;
    try {
      const awbRes = await postAssignAwb(token, shipmentId, quotedCourier?.courierId);
      if (awbRes.data?.response?.data?.awb_code) {
        awbCode = awbRes.data.response.data.awb_code;
        courierName = awbRes.data.response.data.courier_name;
        freightCharge = extractFreight(awbRes.data);
        if (awbRes.data.response.data.courier_company_id) {
          assignedCourierId = String(awbRes.data.response.data.courier_company_id);
        }
      }
    } catch (awbErr) {
      console.warn("[Shiprocket] AWB auto-assignment deferred:", awbErr.response?.data || awbErr.message);
    }

    order.shiprocket = {
      shipmentId: String(shipmentId),
      shiprocketOrderId: String(shiprocketOrderId),
      awb: awbCode,
      courierName: courierName || "Shiprocket Courier Partner",
      // the courier that really took the parcel; until an AWB exists, the one a later retry should ask for
      courierId: assignedCourierId || quotedCourier?.courierId || null,
      currentStatus: awbCode ? "AWB_ASSIGNED" : "NEW",
      currentStatusCode: srData.status_code || 1,
      freightCharge,
      trackingUrl: awbCode ? `https://shiprocket.co/tracking/${awbCode}` : null,
      lastEventAt: new Date(),
      history: [
        {
          status: awbCode ? "AWB_ASSIGNED" : "ORDER_CREATED",
          location: order.address?.city || "",
          timestamp: new Date(),
          remarks: `Shiprocket order #${shiprocketOrderId} created. ${awbCode ? `AWB: ${awbCode}` : "Awaiting AWB"}`,
          source: "api",
        },
      ],
    };

    order.status = "confirmed";
    order.orderStatus = "confirmed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.SELLER_ACCEPTED;
    }
    await order.save();

    emitOrderStatusUpdate(
      order.orderId,
      {
        workflowStatus: order.workflowStatus,
        status: order.status,
        shiprocket: order.shiprocket,
      },
      order.customer?._id || order.customer,
    );

    await invalidateCustomerOrdersCache(order.customer);

    return {
      success: true,
      mode: "LIVE",
      shipment: order.shiprocket,
    };
  } catch (error) {
    console.error("[Shiprocket Create Order Failed]:", error.response?.data || error.message);
    const msg = error.response?.data?.message || error.message;
    throw new Error(`Shiprocket Error: ${typeof msg === "object" ? JSON.stringify(msg) : msg}`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pulls a readable reason out of the different shapes Shiprocket uses for a failed AWB assignment. */
function awbFailureReason(error, data) {
  const parts = [];
  const pick = (v) => {
    if (!v) return;
    if (typeof v === "string") parts.push(v);
    else if (typeof v === "object") parts.push(JSON.stringify(v));
  };
  pick(error?.response?.data?.message);
  pick(data?.message);
  pick(data?.response?.data?.awb_assign_error);
  pick(data?.awb_assign_error);
  if (!parts.length) pick(error?.message);
  return parts.join(" | ").slice(0, 300) || "no reason given";
}

/**
 * Assigns the AWB (courier + tracking number) to a shipment that already exists on Shiprocket.
 * Used when the automatic assignment during booking was skipped or failed: it retries a few
 * times (couriers sometimes answer "try again") and throws only if every attempt failed.
 * Idempotent: an order that already has an AWB is returned untouched.
 */
export async function assignShiprocketAwb(order, { attempts = 3, retryDelayMs = 1500 } = {}) {
  if (order.shiprocket?.awb) return { awb: order.shiprocket.awb, alreadyAssigned: true };

  const shipmentId = order.shiprocket?.shipmentId;
  if (!isValidShipmentId(shipmentId)) {
    const err = new Error("Shipment has not been generated for this order yet");
    err.statusCode = 400;
    throw err;
  }

  if (!isShiprocketConfigured()) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket API credentials are not configured; AWB cannot be assigned");
      err.statusCode = 503;
      throw err;
    }
    const mockAwb = `SR${Math.floor(10000000 + Math.random() * 90000000)}IN`;
    order.shiprocket.simulated = true;
    order.shiprocket.awb = mockAwb;
    order.shiprocket.courierName = order.shiprocket.courierName || "Delhivery Surface";
    order.shiprocket.trackingUrl = `https://shiprocket.co/tracking/${mockAwb}`;
    order.shiprocket.currentStatus = "AWB_ASSIGNED";
    order.shiprocket.history.push({
      status: "AWB_ASSIGNED",
      location: order.address?.city || "",
      timestamp: new Date(),
      remarks: `Simulated local mode: AWB ${mockAwb} generated.`,
      source: "system",
    });
    await order.save();
    return { awb: mockAwb, simulated: true };
  }

  const token = await getShiprocketAuthToken();
  let lastReason = "no reason given";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await postAssignAwb(token, shipmentId, order.shiprocket?.courierId);
      const data = res.data?.response?.data;
      if (data?.awb_code) {
        const sr = order.shiprocket;
        sr.awb = String(data.awb_code);
        sr.courierName = data.courier_name || sr.courierName || "Shiprocket Courier Partner";
        if (data.courier_company_id) sr.courierId = String(data.courier_company_id);
        const assignedFreight = extractFreight(res.data);
        if (assignedFreight !== null) sr.freightCharge = assignedFreight;
        sr.trackingUrl = `https://shiprocket.co/tracking/${sr.awb}`;
        if (["NEW", "ORDER_CREATED", "PENDING_DISPATCH", null, undefined, ""].includes(sr.currentStatus)) {
          sr.currentStatus = "AWB_ASSIGNED";
        }
        sr.lastEventAt = new Date();
        sr.history.push({
          status: "AWB_ASSIGNED",
          location: order.address?.city || "",
          timestamp: new Date(),
          remarks: `AWB ${sr.awb} assigned (${sr.courierName}).`,
          source: "api",
        });
        await order.save();
        return { awb: sr.awb, attempts: attempt };
      }
      lastReason = awbFailureReason(null, res.data);
    } catch (error) {
      lastReason = awbFailureReason(error, error.response?.data);
    }
    if (attempt < attempts) await sleep(retryDelayMs * attempt);
  }

  const err = new Error(`Courier AWB could not be assigned after ${attempts} tries: ${lastReason}`);
  err.statusCode = 502;
  throw err;
}

/**
 * Super Admin: Request Courier Pickup via Shiprocket
 */
export async function requestShiprocketPickup(orderParam) {
  let order = typeof orderParam === "object" ? orderParam : await Order.findOne({ orderId: orderParam });
  if (!order && typeof orderParam === "string") {
    order = await Order.findById(orderParam);
  }
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  const shipmentId = order.shiprocket?.shipmentId;
  if (!isValidShipmentId(shipmentId)) {
    const err = new Error("Shipment has not been generated for this order yet");
    err.statusCode = 400;
    throw err;
  }

  const currentSrStatus = String(order.shiprocket?.currentStatus || "").toUpperCase();
  if (
    currentSrStatus === "PICKUP_SCHEDULED" ||
    currentSrStatus === "PICKUP_QUEUED" ||
    order.shiprocket?.pickupScheduledAt
  ) {
    return {
      success: true,
      mode: isShiprocketConfigured() ? "LIVE" : "SIMULATED",
      message: "Pickup is already scheduled for this shipment.",
      alreadyScheduled: true,
    };
  }

  if (!isShiprocketConfigured()) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket API credentials are not configured; pickup cannot be booked");
      err.statusCode = 503;
      throw err;
    }
    order.shiprocket.currentStatus = "PICKUP_SCHEDULED";
    order.shiprocket.pickupScheduledAt = new Date();
    order.shiprocket.history.push({
      status: "PICKUP_SCHEDULED",
      location: order.address?.city || "Seller Hub",
      timestamp: new Date(),
      remarks: "Courier pickup scheduled (Simulated local mode).",
      source: "manual",
    });
    order.status = "packed";
    order.orderStatus = "packed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.PICKUP_READY;
    }
    await order.save();

    emitOrderStatusUpdate(
      order.orderId,
      {
        workflowStatus: order.workflowStatus,
        status: order.status,
        shiprocket: order.shiprocket,
      },
      order.customer?._id || order.customer,
    );

    await invalidateCustomerOrdersCache(order.customer);

    return { success: true, mode: "SIMULATED", message: "Pickup scheduled successfully" };
  }

  const token = await getShiprocketAuthToken();
  let res;
  try {
    res = await axios.post(
      `${SHIPROCKET_BASE_URL}/courier/generate/pickup`,
      { shipment_id: [shipmentId] },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 }
    );
  } catch (pickupErr) {
    // axios only says "Request failed with status code 400"; Shiprocket's own answer holds the real reason
    // (pickup address not verified, KYC pending, low wallet, already in the pickup queue, ...).
    const body = pickupErr.response?.data;
    const detail = body?.message || body?.errors || body?.response?.data?.pickup_status_message;
    const text = detail ? (typeof detail === "object" ? JSON.stringify(detail) : String(detail)) : pickupErr.message;
    console.error("[Shiprocket Pickup Failed]:", pickupErr.response?.status, body || pickupErr.message);
    if (!/already.*(pickup|queue|scheduled)/i.test(text)) {
      const err = new Error(`Shiprocket pickup request failed (${pickupErr.response?.status || "no response"}): ${text}`.slice(0, 300));
      err.statusCode = pickupErr.response?.status === 400 ? 400 : 502;
      throw err;
    }
    res = { data: body }; // Shiprocket already holds a pickup for this shipment: treat it as scheduled
  }

  order.shiprocket.currentStatus = "PICKUP_SCHEDULED";
  order.shiprocket.pickupScheduledAt = new Date();
  order.shiprocket.history.push({
    status: "PICKUP_SCHEDULED",
    location: order.address?.city || "",
    timestamp: new Date(),
    remarks: "Courier pickup requested on Shiprocket.",
    source: "api",
  });
  order.status = "packed";
  order.orderStatus = "packed";
  if (order.workflowVersion >= 2) {
    order.workflowStatus = WORKFLOW_STATUS.PICKUP_READY;
  }
  await order.save();

  emitOrderStatusUpdate(
    order.orderId,
    {
      workflowStatus: order.workflowStatus,
      status: order.status,
      shiprocket: order.shiprocket,
    },
    order.customer?._id || order.customer,
  );

  await invalidateCustomerOrdersCache(order.customer);

  return { success: true, mode: "LIVE", data: res.data };
}

/**
 * Cancel the courier shipment for an order a seller/admin is cancelling.
 *
 * - Refuses (409) once the courier holds the parcel: cancelling then would refund
 *   the customer while the parcel is still being delivered.
 * - If a shipment/AWB was booked it is cancelled on Shiprocket first, so the
 *   courier never turns up for an order we refunded. If that call fails we throw
 *   and the caller must NOT cancel the order.
 * - Orders with no shipment yet need nothing here.
 */
export async function cancelShiprocketShipmentForOrder(order) {
  assertShipmentCancellable(order);

  const sr = order?.shiprocket;
  if (!isValidShipmentId(sr?.shipmentId) && !isValidShipmentId(sr?.shiprocketOrderId)) {
    return { cancelled: false, reason: "NO_SHIPMENT" };
  }
  if (normalizeShipmentStatus(sr.currentStatus) === "CANCELLED") {
    return { cancelled: false, reason: "ALREADY_CANCELLED" };
  }

  let mode = "SIMULATED";
  if (isShiprocketConfigured()) {
    mode = "LIVE";
    try {
      const token = await getShiprocketAuthToken();
      const headers = { Authorization: `Bearer ${token}` };
      if (sr.awb) {
        await axios.post(
          `${SHIPROCKET_BASE_URL}/orders/cancel/shipment/awbs`,
          { awbs: [String(sr.awb)] },
          { headers, timeout: 15000 },
        );
      }
      if (sr.shiprocketOrderId) {
        const id = Number(sr.shiprocketOrderId);
        try {
          await axios.post(
            `${SHIPROCKET_BASE_URL}/orders/cancel`,
            { ids: [Number.isFinite(id) ? id : sr.shiprocketOrderId] },
            { headers, timeout: 15000 },
          );
        } catch (orderCancelErr) {
          // Shipment (AWB) is already cancelled; the Shiprocket-side order record
          // failing to close is not a reason to keep the customer's order alive.
          if (!sr.awb) throw orderCancelErr;
          console.warn("[Shiprocket] order close after AWB cancel failed:", orderCancelErr.response?.data || orderCancelErr.message);
        }
      }
    } catch (error) {
      const detail = error.response?.data?.message || error.message;
      const err = new Error(
        `Could not cancel the courier shipment on Shiprocket (${typeof detail === "object" ? JSON.stringify(detail) : detail}). Please retry, or cancel it from the Shiprocket panel first.`,
      );
      err.statusCode = 502;
      throw err;
    }
  } else if (!isShiprocketSimulationAllowed()) {
    const err = new Error("Shiprocket API credentials are not configured; the courier shipment cannot be cancelled");
    err.statusCode = 503;
    throw err;
  }

  sr.currentStatus = "CANCELLED";
  sr.lastEventAt = new Date();
  if (!Array.isArray(sr.history)) sr.history = [];
  sr.history.push({
    status: "CANCELLED",
    location: "",
    timestamp: new Date(),
    remarks: "Shipment cancelled before courier pickup",
    source: mode === "LIVE" ? "api" : "system",
  });
  await order.save();

  return { cancelled: true, mode };
}

/**
 * Super Admin: Get printable shipping label URL
 */
export async function getShiprocketLabel(orderParam) {
  let order = typeof orderParam === "object" ? orderParam : await Order.findOne({ orderId: orderParam });
  if (!order && typeof orderParam === "string") {
    order = await Order.findById(orderParam);
  }
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  const shipmentId = order.shiprocket?.shipmentId;
  if (!isValidShipmentId(shipmentId)) {
    const err = new Error("No shipment exists for this order");
    err.statusCode = 400;
    throw err;
  }

  if (!isShiprocketConfigured()) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket API credentials are not configured; label cannot be generated");
      err.statusCode = 503;
      throw err;
    }
    return {
      success: true,
      labelUrl: order.shiprocket?.labelUrl || `https://shiprocket.co/tracking/${order.shiprocket?.awb}`,
    };
  }

  const token = await getShiprocketAuthToken();
  let res;
  try {
    res = await axios.post(
      `${SHIPROCKET_BASE_URL}/courier/generate/label`,
      { shipment_id: [shipmentId] },
      { headers: { Authorization: `Bearer ${token}` } }
    );
  } catch (error) {
    // Shiprocket hiccup: a label we already saved still works for the parcel.
    if (order.shiprocket?.labelUrl) return { success: true, labelUrl: order.shiprocket.labelUrl, cached: true };
    throw error;
  }

  const labelUrl = res.data?.label_url;
  if (labelUrl) {
    order.shiprocket.labelUrl = labelUrl;
    await order.save();
  }

  return { success: true, labelUrl };
}

/**
 * Creates a reverse courier pickup via Shiprocket for returned items.
 * Origin = Customer delivery address
 * Destination = Seller shop address
 */
export async function createShiprocketReversePickup(orderParam) {
  let order = typeof orderParam === "object" ? orderParam : await Order.findOne({ orderId: orderParam });
  if (!order && typeof orderParam === "string") {
    order = await Order.findById(orderParam);
  }
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  if (order.fulfillmentType !== "SHIPROCKET") {
    const err = new Error("Order is not a Shiprocket courier order");
    err.statusCode = 400;
    throw err;
  }

  // Populate seller details if needed
  let seller = null;
  if (order.seller) {
    seller = await Seller.findById(order.seller).lean();
  }

  const destinationName = seller?.shopName || "Anushka Connect Central Store";
  const destinationPhone = seller?.phone || order.address?.phone || "9999999999";
  const destinationAddress = seller?.address || "Jhansi Store Hub";
  const destinationCity = seller?.city || "Jhansi";
  const destinationState = seller?.state || "Uttar Pradesh";
  const destinationPincode = seller?.pincode || "284001";

  if (!isShiprocketConfigured()) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket credentials are not configured for reverse pickup");
      err.statusCode = 503;
      throw err;
    }
    // Simulation mode for local development
    const randomSuffix = Math.floor(10000000 + Math.random() * 90000000);
    const mockReverseAwb = `SR_RET_${randomSuffix}IN`;
    const mockReverseShipmentId = `SHP_RET_${Date.now()}`;
    const mockCourier = "Delhivery Surface Reverse";

    if (!order.shiprocket) {
      order.shiprocket = { history: [] };
    }
    order.shiprocket.simulated = true;
    order.shiprocket.reverseShipmentId = String(mockReverseShipmentId);
    order.shiprocket.reverseAwb = mockReverseAwb;
    order.shiprocket.reverseCourierName = mockCourier;
    order.shiprocket.reverseStatus = "REVERSE_PICKUP_SCHEDULED";
    order.shiprocket.reverseLabelUrl = `https://shiprocket.co/tracking/${mockReverseAwb}`;
    order.shiprocket.history.push({
      status: "REVERSE_PICKUP_SCHEDULED",
      location: order.address?.city || "Customer Address",
      timestamp: new Date(),
      remarks: `Shiprocket courier reverse pickup scheduled. Reverse AWB: ${mockReverseAwb}`,
      source: "simulation",
    });

    order.returnStatus = "return_pickup_assigned";
    await order.save();

    emitOrderStatusUpdate(
      order.orderId,
      {
        returnStatus: order.returnStatus,
        shiprocket: order.shiprocket,
      },
      order.customer?._id || order.customer
    );

    return {
      success: true,
      mode: "SIMULATED",
      message: `Reverse courier pickup scheduled. Reverse AWB: ${mockReverseAwb}`,
      reverseAwb: mockReverseAwb,
      reverseShipmentId: mockReverseShipmentId,
      courierName: mockCourier,
      labelUrl: order.shiprocket.reverseLabelUrl,
    };
  }

  const token = await getShiprocketAuthToken();

  const returnItems = (Array.isArray(order.returnItems) && order.returnItems.length > 0)
    ? order.returnItems
    : order.items;

  const orderItems = returnItems.map((item, idx) => ({
    name: item.name || `Item ${idx + 1}`,
    sku: item.sku || `SKU-${idx + 1}`,
    units: item.quantity || 1,
    selling_price: item.price || 1,
    discount: 0,
    qc_enable: true,
  }));

  const payload = {
    order_id: `${order.orderId}-RET`,
    order_date: new Date().toISOString().slice(0, 10),
    channel_id: "",
    pickup_customer_name: order.address?.name || "Customer",
    pickup_last_name: "",
    pickup_address: order.address?.address || order.address?.fullAddress || "Customer Address",
    pickup_address_2: "",
    pickup_city: order.address?.city || "",
    pickup_state: order.address?.state || "",
    pickup_country: "India",
    pickup_pincode: String(order.address?.pincode || "").trim(),
    pickup_email: order.address?.email || "customer@anushkaconnect.com",
    pickup_phone: String(order.address?.phone || "").trim(),
    shipping_customer_name: destinationName,
    shipping_address: destinationAddress,
    shipping_city: destinationCity,
    shipping_state: destinationState,
    shipping_country: "India",
    shipping_pincode: String(destinationPincode).trim(),
    shipping_phone: String(destinationPhone).trim(),
    order_items: orderItems,
    payment_method: "Prepaid",
    sub_total: order.returnRefundAmount || 100,
    length: 10,
    breadth: 10,
    height: 10,
    weight: 0.5,
  };

  try {
    const retRes = await axios.post(`${SHIPROCKET_BASE_URL}/orders/create/return`, payload, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 20000,
    });

    const retData = retRes.data;
    const reverseShipmentId = retData.shipment_id || retData.order_id;
    const reverseAwb = retData.awb_code || `SR_RET_${Date.now()}`;
    const reverseCourier = retData.courier_name || "Shiprocket Reverse Logistics";
    const reverseLabelUrl = retData.label_url || `https://shiprocket.co/tracking/${reverseAwb}`;

    if (!order.shiprocket) {
      order.shiprocket = { history: [] };
    }
    order.shiprocket.reverseShipmentId = String(reverseShipmentId);
    order.shiprocket.reverseAwb = reverseAwb;
    order.shiprocket.reverseCourierName = reverseCourier;
    const reverseFreight = extractFreight(retData);
    if (reverseFreight !== null) {
      order.returnFreightCharge = reverseFreight;
      order.returnFreightSource = "shiprocket";
    }
    order.shiprocket.reverseStatus = "REVERSE_PICKUP_SCHEDULED";
    order.shiprocket.reverseLabelUrl = reverseLabelUrl;
    order.shiprocket.history.push({
      status: "REVERSE_PICKUP_SCHEDULED",
      location: order.address?.city || "",
      timestamp: new Date(),
      remarks: `Shiprocket reverse pickup booked. Reverse AWB: ${reverseAwb}`,
      source: "api",
    });

    order.returnStatus = "return_pickup_assigned";
    await order.save();

    emitOrderStatusUpdate(
      order.orderId,
      {
        returnStatus: order.returnStatus,
        shiprocket: order.shiprocket,
      },
      order.customer?._id || order.customer
    );

    return {
      success: true,
      mode: "LIVE",
      message: `Reverse pickup booked successfully. Reverse AWB: ${reverseAwb}`,
      reverseAwb,
      reverseShipmentId,
      courierName: reverseCourier,
      labelUrl: reverseLabelUrl,
    };
  } catch (err) {
    console.error("[Shiprocket Reverse Pickup Error]:", err.response?.data || err.message);
    throw new Error(`Failed to create Shiprocket reverse pickup: ${err.response?.data?.message || err.message}`);
  }
}

/**
 * Fetch or generate Reverse Shipping Label for a Return Order
 */
export async function getShiprocketReverseLabel(orderParam) {
  let order = typeof orderParam === "object" ? orderParam : await Order.findOne({ orderId: orderParam });
  if (!order && typeof orderParam === "string") {
    order = await Order.findById(orderParam);
  }
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  const reverseShipmentId = order.shiprocket?.reverseShipmentId;
  const reverseAwb = order.shiprocket?.reverseAwb;

  if (!reverseShipmentId && !reverseAwb) {
    const err = new Error("No reverse shipment booked for this order yet");
    err.statusCode = 400;
    throw err;
  }

  if (!isShiprocketConfigured()) {
    if (!isShiprocketSimulationAllowed()) {
      const err = new Error("Shiprocket API credentials are not configured; reverse label cannot be generated");
      err.statusCode = 503;
      throw err;
    }
    const simulatedLabel = order.shiprocket?.reverseLabelUrl || `https://shiprocket.co/tracking/${reverseAwb || "SR_RET_MOCK"}`;
    return {
      success: true,
      labelUrl: simulatedLabel,
      reverseAwb,
    };
  }

  try {
    const token = await getShiprocketAuthToken();
    const res = await axios.post(
      `${SHIPROCKET_BASE_URL}/courier/generate/label`,
      { shipment_id: [reverseShipmentId] },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const labelUrl = res.data?.label_url || `https://shiprocket.co/tracking/${reverseAwb}`;
    if (labelUrl) {
      order.shiprocket.reverseLabelUrl = labelUrl;
      await order.save();
    }
    return { success: true, labelUrl, reverseAwb };
  } catch (error) {
    return {
      success: true,
      labelUrl: order.shiprocket?.reverseLabelUrl || `https://shiprocket.co/tracking/${reverseAwb}`,
      reverseAwb,
    };
  }
}

/**
 * Update Shiprocket Reverse Pickup Status (Manual simulation, webhook, or admin)
 * Valid statuses:
 * - REVERSE_PICKUP_SCHEDULED
 * - PICKED_UP / IN_TRANSIT / REVERSE_IN_TRANSIT
 * - DELIVERED / REVERSE_DELIVERED
 * - CANCELLED / REVERSE_CANCELLED
 */
export async function updateShiprocketReverseStatus(orderParam, { status, remarks = "", location = "" } = {}, updatedBy = null) {
  let order = typeof orderParam === "object" ? orderParam : await Order.findOne({
    $or: [{ orderId: orderParam }, { _id: String(orderParam).match(/^[0-9a-fA-F]{24}$/) ? orderParam : null }],
  });

  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  if (order.fulfillmentType !== "SHIPROCKET") {
    const err = new Error("Order is not a Shiprocket courier order");
    err.statusCode = 400;
    throw err;
  }

  const upperStatus = String(status || "").toUpperCase().trim();
  let pickupCancelled = false;
  const validReverseStatuses = [
    "REVERSE_PICKUP_SCHEDULED",
    "PICKUP_SCHEDULED",
    "PICKED_UP",
    "IN_TRANSIT",
    "REVERSE_IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "REVERSE_DELIVERED",
    "CANCELLED",
    "REVERSE_CANCELLED",
  ];

  if (!validReverseStatuses.includes(upperStatus)) {
    const err = new Error(`Invalid reverse status: ${status}. Valid options: ${validReverseStatuses.join(", ")}`);
    err.statusCode = 400;
    throw err;
  }

  if (!order.shiprocket) {
    order.shiprocket = { history: [] };
  }

  order.shiprocket.reverseStatus = upperStatus;
  order.shiprocket.lastEventAt = new Date();

  // Synchronize returnStatus with Reverse Logistics timeline
  if (upperStatus === "DELIVERED" || upperStatus === "REVERSE_DELIVERED") {
    order.status = "returned";
    order.returnStatus = "returned";
    if (!order.returnDeliveredBackAt) {
      order.returnDeliveredBackAt = new Date();
    }
    if (!order.returnDropVerifiedAt) {
      order.returnDropVerifiedAt = new Date();
    }
  } else if (
    upperStatus === "PICKED_UP" ||
    upperStatus === "IN_TRANSIT" ||
    upperStatus === "REVERSE_IN_TRANSIT" ||
    upperStatus === "OUT_FOR_DELIVERY"
  ) {
    order.returnStatus = "return_in_transit";
    if (!order.returnPickedAt) {
      order.returnPickedAt = new Date();
    }
  } else if (upperStatus === "REVERSE_PICKUP_SCHEDULED" || upperStatus === "PICKUP_SCHEDULED") {
    order.returnStatus = "return_pickup_assigned";
  } else if (upperStatus === "CANCELLED" || upperStatus === "REVERSE_CANCELLED") {
    // The courier cancelled the PICKUP. That is not a rejection of the customer's return: it goes back to
    // "approved", the old booking is cleared, and the recovery job books a new pickup (the admin is told if
    // that keeps failing).
    order.returnStatus = "return_approved";
    order.shiprocket.reverseStatus = upperStatus;
    order.shiprocket.reverseAwb = null;
    order.shiprocket.reverseShipmentId = null;
    order.shiprocket.reverseCourierName = null;
    order.shiprocket.reverseLabelUrl = null;
    order.returnPickupAlertedAt = null;
    order.returnPickupStuckAt = new Date();
    order.returnPickupRecoveryAttempts = 0;
    order.returnPickupRecoveryAt = null;
    pickupCancelled = true;
  }

  order.shiprocket.history.push({
    status: upperStatus,
    location: location || order.address?.city || "Shiprocket Reverse Hub",
    timestamp: new Date(),
    remarks: remarks || `Reverse shipment updated to ${upperStatus}`,
    source: updatedBy ? "manual" : "webhook",
  });

  await order.save();

  if (pickupCancelled) {
    const { notifyReturnPickupDelayed } = await import("../order/returnPickupRecoveryService.js");
    await notifyReturnPickupDelayed(order, remarks || "The courier cancelled the return pickup. A new pickup will be booked automatically.");
  }

  emitOrderStatusUpdate(
    order.orderId,
    {
      returnStatus: order.returnStatus,
      shiprocket: order.shiprocket,
    },
    order.customer?._id || order.customer
  );

  return {
    success: true,
    message: `Shiprocket reverse status updated to ${upperStatus} (returnStatus: ${order.returnStatus})`,
    orderId: order.orderId,
    returnStatus: order.returnStatus,
    reverseStatus: order.shiprocket.reverseStatus,
    reverseAwb: order.shiprocket.reverseAwb,
  };
}

/**
 * Super Admin: Manual Status Update
 * Fulfills requirement: "in shiprocket order give manual status update option as well"
 */
export async function updateShiprocketManualStatus(orderId, { status, remarks = "", location = "" } = {}, adminId = null) {
  const order = await Order.findOne({
    $or: [{ orderId }, { _id: orderId.match(/^[0-9a-fA-F]{24}$/) ? orderId : null }],
  });

  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }
  if (isAwaitingConfirmation(order)) {
    const err = new Error(CONFIRM_FIRST_MESSAGE);
    err.statusCode = 409;
    throw err;
  }

  const upperStatus = String(status || "").toUpperCase().trim();
  const validStatuses = [
    "NEW",
    "AWB_ASSIGNED",
    "PICKUP_SCHEDULED",
    "PICKUP_QUEUED",
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
    "RTO_INITIATED",
    "RTO_DELIVERED",
  ];

  if (!validStatuses.includes(upperStatus)) {
    const err = new Error(`Invalid status: ${status}. Valid options: ${validStatuses.join(", ")}`);
    err.statusCode = 400;
    throw err;
  }

  if (!order.shiprocket) {
    order.shiprocket = { history: [] };
  }

  // Same forward-only rule as the webhook: a manual update must not re-run
  // settlement/refunds on a finished order or move the shipment backwards.
  const staleReason = outOfOrderReason(order, normalizeShipmentStatus(upperStatus));
  if (staleReason) {
    const err = new Error(
      staleReason === "duplicate"
        ? `Shipment is already ${upperStatus}`
        : `Cannot set ${upperStatus}: ${staleReason}`,
    );
    err.statusCode = 409;
    throw err;
  }

  order.shiprocket.currentStatus = upperStatus;
  order.shiprocket.lastEventAt = new Date();

  // Map Shiprocket courier status to core order status
  if (upperStatus === "DELIVERED") {
    order.status = "delivered";
    order.orderStatus = "delivered";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.DELIVERED;
    }
    order.deliveredAt = new Date();
    order.shiprocket.deliveredAt = new Date();
  } else if (upperStatus === "OUT_FOR_DELIVERY") {
    order.status = "out_for_delivery";
    order.orderStatus = "out_for_delivery";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.OUT_FOR_DELIVERY;
    }
    order.outForDeliveryAt = new Date();
  } else if (upperStatus === "IN_TRANSIT") {
    order.status = "packed";
    order.orderStatus = "packed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.PICKUP_READY;
    }
    if (!order.shiprocket.shippedAt) order.shiprocket.shippedAt = new Date();
  } else if (upperStatus === "PICKUP_SCHEDULED") {
    order.status = "packed";
    order.orderStatus = "packed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.PICKUP_READY;
    }
    if (!order.shiprocket.pickupScheduledAt) order.shiprocket.pickupScheduledAt = new Date();
  } else if (upperStatus === "CANCELLED" || upperStatus === "RTO_DELIVERED" || upperStatus === "RTO_ACKNOWLEDGED") {
    order.status = "cancelled";
    order.orderStatus = "cancelled";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.CANCELLED;
    }
    order.cancelledBy = "system";
    order.cancelReason = upperStatus === "CANCELLED"
      ? (remarks || "Shiprocket shipment cancelled")
      : (remarks || "Package returned to seller (RTO delivered)");
  }

  order.shiprocket.history.push({
    status: upperStatus,
    location: location || order.address?.city || "Admin Manual Update",
    timestamp: new Date(),
    remarks: remarks || `Manually marked as ${upperStatus} by Administrator`,
    source: "manual",
  });

  await order.save();

  if (upperStatus === "DELIVERED") {
    try {
      await applyDeliveredSettlement(order, order.orderId);
    } catch (settleErr) {
      console.error("[Shiprocket] applyDeliveredSettlement error:", settleErr.message);
    }
    emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_DELIVERED, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
    });
  } else if (upperStatus === "CANCELLED" || upperStatus === "RTO_DELIVERED" || upperStatus === "RTO_ACKNOWLEDGED") {
    try {
      await compensateOrderCancellation(order, order.orderId, {
        reason: order.cancelReason || remarks || "Shiprocket shipment cancelled or returned to seller (RTO)",
        // returned to origin = the customer did not take the parcel
        forfeitCodAdvance: upperStatus !== "CANCELLED",
      });
    } catch (cancelErr) {
      console.error("[Shiprocket] compensateOrderCancellation error:", cancelErr.message);
    }
    emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_CANCELLED, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
      customerMessage: upperStatus.includes("RTO")
        ? "Your order was returned to seller."
        : "Your order shipment was cancelled.",
      sellerMessage: `Order #${order.orderId} was marked as ${upperStatus}.`,
    });
  } else if (upperStatus === "OUT_FOR_DELIVERY") {
    emitNotificationEvent(NOTIFICATION_EVENTS.OUT_FOR_DELIVERY, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
    });
  } else if (upperStatus === "IN_TRANSIT" || upperStatus === "PICKUP_SCHEDULED") {
    emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_PACKED, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
    });
  }

  emitOrderStatusUpdate(
    order.orderId,
    {
      workflowStatus: order.workflowStatus,
      status: order.status,
      shiprocket: order.shiprocket,
    },
    order.customer?._id || order.customer,
  );

  await invalidateCustomerOrdersCache(order.customer);

  return {
    success: true,
    message: `Shiprocket status updated to ${upperStatus}`,
    order,
  };
}

/**
 * Webhook Handler: Process Shiprocket status notifications
 */
export async function processShiprocketWebhook(payload = {}, headers = {}) {
  // Shiprocket webhook format:
  // { awb: "123", current_status: "DELIVERED", order_id: "ORD-xxx", current_timestamp: "...", ... }
  const awb = payload.awb || payload.awb_code;
  const orderId = payload.order_id;
  // Normalised once ("IN TRANSIT" -> "IN_TRANSIT", "CANCELED" -> "CANCELLED") so
  // every comparison below, the stored status and all UIs agree on one spelling.
  const statusRaw = normalizeShipmentStatus(payload.current_status || payload.shipment_status);
  const location = payload.location || payload.destination || "";
  const remarks = payload.status_remarks || payload.scans?.[0]?.activity || `Webhook event: ${statusRaw}`;

  if (!awb && !orderId) {
    return { success: false, message: "Missing AWB or Order ID in webhook payload" };
  }
  if (!statusRaw) {
    return { success: false, message: "Missing shipment status in webhook payload" };
  }

  const matches = [];
  if (orderId) {
    const rawId = String(orderId).trim();
    const cleanId = rawId.replace(/-RET$/, "");
    matches.push(
      { orderId: rawId },
      { orderId: cleanId },
      { "shiprocket.shiprocketOrderId": rawId },
      { "shiprocket.reverseShipmentId": rawId }
    );
  }
  if (awb) {
    matches.push(
      { "shiprocket.awb": String(awb) },
      { "shiprocket.reverseAwb": String(awb) }
    );
  }
  const query = { $or: matches };

  const order = await Order.findOne(query);
  if (!order) {
    return { success: false, message: "Order not found for webhook notification" };
  }
  if (order.fulfillmentType !== "SHIPROCKET") {
    return { success: false, message: "Order is not a Shiprocket shipment" };
  }
  const isReverseEvent = Boolean(
    payload.is_return ||
    (orderId && String(orderId).endsWith("-RET")) ||
    (awb && order.shiprocket?.reverseAwb && String(awb) === String(order.shiprocket.reverseAwb)) ||
    (payload.shipment_id && order.shiprocket?.reverseShipmentId && String(payload.shipment_id) === String(order.shiprocket.reverseShipmentId)) ||
    (order.returnStatus && order.returnStatus !== "none" && !["delivered", "cancelled"].includes(order.returnStatus) && (statusRaw.includes("REVERSE") || statusRaw.includes("PICK")))
  );

  if (isReverseEvent) {
    let mappedReverseStatus = "IN_TRANSIT";
    if (statusRaw.includes("DELIVERED")) {
      mappedReverseStatus = "DELIVERED";
    } else if (statusRaw.includes("CANCEL")) {
      mappedReverseStatus = "CANCELLED";
    } else if (statusRaw.includes("PICKED") || statusRaw.includes("TRANSIT") || statusRaw.includes("SHIPPED")) {
      mappedReverseStatus = "IN_TRANSIT";
    } else if (statusRaw.includes("SCHEDULED")) {
      mappedReverseStatus = "REVERSE_PICKUP_SCHEDULED";
    }

    return await updateShiprocketReverseStatus(order, {
      status: mappedReverseStatus,
      remarks,
      location,
    });
  }

  if (awb && order.shiprocket?.awb && String(awb) !== String(order.shiprocket.awb)) {
    return { success: false, message: "AWB does not match this order" };
  }

  if (!order.shiprocket) order.shiprocket = { history: [] };
  if (!Array.isArray(order.shiprocket.history)) order.shiprocket.history = [];

  const discrepancyAmt = Number(payload.weight_discrepancy_amount || payload.discrepancy_amount || 0);
  const recordDiscrepancy = () => {
    if (!(discrepancyAmt > 0)) return false;
    order.shiprocket.weightDiscrepancyAmount = discrepancyAmt;
    order.shiprocket.weightDiscrepancyReason = payload.discrepancy_reason || "Weight discrepancy reported by courier partner";
    if (payload.charged_weight) order.shiprocket.chargedWeightKg = Number(payload.charged_weight);
    if (payload.entered_weight) order.shiprocket.enteredWeightKg = Number(payload.entered_weight);
    order.shiprocket.history.push({
      status: "WEIGHT_DISCREPANCY",
      location: location || "Courier Hub",
      timestamp: new Date(),
      remarks: `Weight discrepancy of ₹${discrepancyAmt} logged (deducted from seller payout). Reason: ${order.shiprocket.weightDiscrepancyReason}`,
      source: "webhook",
    });
    return true;
  };

  // Forward-only guard: late / duplicate / out-of-order courier events must never
  // move a finished or further-along order backwards (e.g. DELIVERED -> packed).
  const ignoreReason = outOfOrderReason(order, statusRaw);
  if (ignoreReason) {
    // A weight penalty can arrive on a stale event; it is still real money.
    if (ignoreReason !== "duplicate" && recordDiscrepancy()) {
      await order.save();
      await applyWeightDiscrepancyToSeller(order._id).catch((e) => console.error("[Shiprocket] weight charge not applied:", e.message));
    }
    return {
      success: true,
      duplicate: ignoreReason === "duplicate",
      ignored: ignoreReason !== "duplicate",
      message: ignoreReason === "duplicate"
        ? "Shipment status already processed"
        : `Shipment event ignored (${ignoreReason})`,
    };
  }

  // Courier picked the parcel up / it is moving: customer should see "shipped".
  const inTransit = isInTransitStatus(statusRaw);

  order.shiprocket.currentStatus = statusRaw;
  order.shiprocket.lastEventAt = new Date();
  // AWB can be assigned later than shipment creation: link it (and its
  // tracking URL) as soon as the webhook reports it.
  if (awb && !order.shiprocket.awb) {
    order.shiprocket.awb = awb;
    if (!order.shiprocket.trackingUrl) {
      order.shiprocket.trackingUrl = `https://shiprocket.co/tracking/${awb}`;
    }
  }
  // Replace the placeholder name we store before a real courier is known.
  if (
    payload.courier_name &&
    (!order.shiprocket.courierName || order.shiprocket.courierName === "Shiprocket Courier Partner")
  ) {
    order.shiprocket.courierName = payload.courier_name;
  }
  if (payload.etd) {
    order.shiprocket.etd = payload.etd;
  }

  const discrepancyRecorded = recordDiscrepancy();

  if (statusRaw === "DELIVERED") {
    order.status = "delivered";
    order.orderStatus = "delivered";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.DELIVERED;
    }
    order.deliveredAt = new Date();
    order.shiprocket.deliveredAt = new Date();
  } else if (statusRaw === "OUT_FOR_DELIVERY") {
    order.status = "out_for_delivery";
    order.orderStatus = "out_for_delivery";
    order.outForDeliveryAt = order.outForDeliveryAt || new Date();
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.OUT_FOR_DELIVERY;
    }
  } else if (inTransit) {
    order.status = "packed";
    order.orderStatus = "packed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.PICKUP_READY;
    }
    if (!order.shiprocket.shippedAt) order.shiprocket.shippedAt = new Date();
  } else if (isPickupScheduledStatus(statusRaw)) {
    // Pickup booked (possibly directly in the Shiprocket panel): seller side is done.
    order.status = "packed";
    order.orderStatus = "packed";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.PICKUP_READY;
    }
    if (!order.shiprocket.pickupScheduledAt) order.shiprocket.pickupScheduledAt = new Date();
  } else if (isCancelledStatus(statusRaw)) {
    order.status = "cancelled";
    order.orderStatus = "cancelled";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.CANCELLED;
    }
  }

  order.shiprocket.history.push({
    status: statusRaw,
    location,
    timestamp: new Date(),
    remarks,
    source: "webhook",
  });

  await order.save();

  // A weight charge that arrives after the payout exists is taken from the seller now (before delivery
  // settlement it is skipped here and taken when the payout is created).
  if (discrepancyRecorded) {
    await applyWeightDiscrepancyToSeller(order._id).catch((e) => console.error("[Shiprocket Webhook] weight charge not applied:", e.message));
  }

  if (statusRaw === "DELIVERED") {
    try {
      await applyDeliveredSettlement(order, order.orderId);
    } catch (settleErr) {
      console.error("[Shiprocket Webhook] applyDeliveredSettlement error:", settleErr.message);
    }
    emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_DELIVERED, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
    });
  } else if (isCancelledStatus(statusRaw) || isRtoDeliveredStatus(statusRaw)) {
    const isRto = isRtoStatus(statusRaw);
    order.status = "cancelled";
    order.orderStatus = "cancelled";
    if (order.workflowVersion >= 2) {
      order.workflowStatus = WORKFLOW_STATUS.CANCELLED;
    }
    order.cancelledBy = "system";
    order.cancelReason = isRto
      ? (remarks || "Package returned to seller (RTO delivered)")
      : (remarks || "Shiprocket shipment cancelled");
    await order.save();

    try {
      await compensateOrderCancellation(order, order.orderId, {
        reason: order.cancelReason,
        forfeitCodAdvance: isRto,
      });
    } catch (cancelErr) {
      console.error("[Shiprocket Webhook] compensateOrderCancellation error:", cancelErr.message);
    }
    emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_CANCELLED, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
      customerMessage: isRto ? "Your order was returned to seller." : "Your order shipment was cancelled.",
      sellerMessage: `Order #${order.orderId} shipment was marked ${statusRaw}.`,
    });
  } else if (statusRaw === "OUT_FOR_DELIVERY") {
    emitNotificationEvent(NOTIFICATION_EVENTS.OUT_FOR_DELIVERY, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
    });
  } else if (inTransit) {
    emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_PACKED, {
      orderId: order.orderId,
      customerId: order.customer?._id || order.customer,
      userId: order.customer?._id || order.customer,
      sellerId: order.seller?._id || order.seller,
    });
  }

  emitOrderStatusUpdate(
    order.orderId,
    {
      workflowStatus: order.workflowStatus,
      status: order.status,
      shiprocket: order.shiprocket,
    },
    order.customer?._id || order.customer,
  );

  await invalidateCustomerOrdersCache(order.customer);

  return {
    success: true,
    message: `Order #${order.orderId} updated via Shiprocket webhook: ${statusRaw}`,
  };
}

/**
 * Super Admin: Manually Record Weight Discrepancy for Shiprocket Order
 * Ensures platform safety: the discrepancy penalty is deducted from the seller's payout.
 */
export async function recordShiprocketWeightDiscrepancy(orderId, { discrepancyAmount, reason = "", chargedWeightKg = 0, enteredWeightKg = 0 } = {}) {
  const query = mongoose.Types.ObjectId.isValid(orderId) ? { _id: orderId } : { orderId };
  const order = await Order.findOne(query);
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }
  const amt = Number(discrepancyAmount ?? NaN);
  const alreadyCharged = Number(order.shiprocket?.weightDiscrepancyAmount || 0);
  // 0 is allowed only to WAIVE a charge that was recorded earlier (the seller gets it back).
  if (!Number.isFinite(amt) || amt < 0 || (amt === 0 && !(alreadyCharged > 0))) {
    const err = new Error("Valid positive discrepancy penalty amount is required");
    err.statusCode = 400;
    throw err;
  }
  if (!order.shiprocket) order.shiprocket = { history: [] };
  order.shiprocket.weightDiscrepancyAmount = amt;
  order.shiprocket.weightDiscrepancyReason = reason || "Weight discrepancy recorded by Admin";
  if (chargedWeightKg) order.shiprocket.chargedWeightKg = Number(chargedWeightKg);
  if (enteredWeightKg) order.shiprocket.enteredWeightKg = Number(enteredWeightKg);
  order.shiprocket.history.push({
    status: "WEIGHT_DISCREPANCY",
    location: "Admin Portal",
    timestamp: new Date(),
    remarks: `Weight discrepancy of ₹${amt} manually recorded by Admin. Reason: ${order.shiprocket.weightDiscrepancyReason}`,
    source: "manual",
  });
  await order.save();
  const applied = await applyWeightDiscrepancyToSeller(order._id);
  return {
    success: true,
    message: amt === 0 ? "Weight discrepancy waived" : `Weight discrepancy of ₹${amt} recorded`,
    order,
    applied,
  };
}


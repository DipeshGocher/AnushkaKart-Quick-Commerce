import client from "./client";
import { getWithDedupe, invalidateCache, TTL } from "./dedupe";

const enc = (v) => encodeURIComponent(String(v ?? "").trim());

// One place for every customer API call. Paths, payloads and response shapes are the same as the web app
// (frontend/src/modules/customer/services/customerApi.js).
export const customerApi = {
  // Auth
  sendLoginOtp: (data) => client.post("/customer/send-login-otp", data),
  sendSignupOtp: (data) => client.post("/customer/send-signup-otp", data),
  verifyOtp: (data) => client.post("/customer/verify-otp", data),
  getProfile: () => getWithDedupe("/customer/profile", {}, { ttl: 5000 }),
  updateProfile: (data) => {
    invalidateCache("/customer/profile");
    return client.put("/customer/profile", data);
  },
  deleteAccount: () => client.delete("/customer/delete-account"),

  // Wallet (refund money, withdrawable to bank / UPI; never spent at checkout)
  getWalletTransactions: (params) => getWithDedupe("/customer/transactions", params),
  getWallet: () => client.get("/customer/wallet"),
  saveWalletAccount: (data) => client.put("/customer/wallet/account", data),
  withdrawWallet: (data) => client.post("/customer/wallet/withdraw", data),

  // Catalog
  getCategories: (params) => getWithDedupe("/categories", params, { ttl: TTL.LONG }),
  getProducts: (params) => getWithDedupe("/products", params, { ttl: TTL.MEDIUM }),
  getHeaderProducts: (params) => getWithDedupe("/products/header-products", params, { ttl: TTL.MEDIUM }),
  getBrands: (params) => getWithDedupe("/brands", params, { ttl: TTL.LONG }),
  getProductById: (id, params) => getWithDedupe(`/products/${id}`, params),

  // Sellers & location
  getNearbySellers: (params) => getWithDedupe("/seller/nearby", params),
  reverseGeocode: (params) => getWithDedupe("/maps/reverse-geocode", params, { ttl: 60000 }),

  // Cart
  getCart: () => getWithDedupe("/cart", {}, { ttl: 2000 }),
  addToCart: (data) => {
    invalidateCache("/cart");
    return client.post("/cart/add", data);
  },
  updateCartQuantity: (data) => {
    invalidateCache("/cart");
    return client.put("/cart/update", data);
  },
  removeFromCart: (productId, variantSku = "") => {
    invalidateCache("/cart");
    const sku = String(variantSku || "").trim();
    return client.delete(`/cart/remove/${productId}`, { params: sku ? { variantSku: sku } : {} });
  },
  clearCart: () => {
    invalidateCache("/cart");
    return client.delete("/cart/clear");
  },

  // Wishlist
  getWishlist: (params) => getWithDedupe("/wishlist", params, { ttl: 5000 }),
  addToWishlist: (data) => {
    invalidateCache("/wishlist");
    return client.post("/wishlist/add", data);
  },
  toggleWishlist: (data) => {
    invalidateCache("/wishlist");
    return client.post("/wishlist/toggle", data);
  },
  removeFromWishlist: (productId) => {
    invalidateCache("/wishlist");
    return client.delete(`/wishlist/remove/${productId}`);
  },

  // Orders (checkout calls get an explicit timeout so the screen never waits forever)
  checkoutPreview: (data) => client.post("/orders/checkout/preview", data, { timeout: 120000 }),
  previewCheckoutFinance: (data) => client.post("/orders/checkout/preview", data, { timeout: 120000 }),
  createOrder: (data) => client.post("/orders", data, { timeout: 120000 }),
  verifyOnlineOrderPayment: (orderId, data) => client.post(`/orders/${orderId}/payment/verify-online`, data),
  submitOrderUtr: (orderId, data) => client.post(`/orders/${orderId}/payment/submit-utr`, data),
  placeOrder: (data) => client.post("/orders/place", data, { timeout: 120000 }),
  getMyOrders: () => getWithDedupe("/orders/my-orders"),
  getMyOrdersForList: () => getWithDedupe("/orders/my-orders", { limit: 100 }),
  getOrderDetails: (orderId) => getWithDedupe(`/orders/details/${enc(orderId)}`, {}, { ttl: 0 }),
  getOrderRoute: (orderId, params) => client.get(`/orders/workflow/${orderId}/route`, { params }),
  cancelOrder: (orderId, data) => client.put(`/orders/cancel/${orderId}`, data),
  getReturnReasons: () => client.get("/orders/return-reasons"),
  requestReturn: (orderId, data) => client.post(`/orders/${orderId}/returns`, data),
  getReturnDetails: (orderId) => client.get(`/orders/${enc(orderId)}/returns`),
  raiseReturnDispute: (orderId, data) => client.post(`/orders/returns/${enc(orderId)}/dispute`, data),

  // Payments
  createPaymentOrder: (data) => client.post("/payments/create-order", data),
  verifyPaymentStatus: (id) => client.get(`/payments/status/${id}`),

  // EMI / finance quotation
  getEmiHeaders: () => client.get("/emi/enabled-headers"),
  getEmiProductInfo: (productId, variant) => client.get(`/emi/product/${enc(productId)}`, { params: { variant } }),
  calculateEmi: (data) => client.post("/emi/calculate", data),
  calculateEmiOptions: (data) => client.post("/emi/calculate-options", data),
  createEmiQuote: (data) => client.post("/emi/quotes", data),

  // Reviews & support
  getProductReviews: (productId) => getWithDedupe(`/reviews/product/${productId}`),
  getMyReviews: () => client.get("/reviews/mine"),
  checkReviewEligibility: (productId) => client.get(`/reviews/check-eligibility/${productId}`),
  submitReview: (data) => {
    invalidateCache("/reviews/product");
    return client.post("/reviews/submit", data);
  },
  createTicket: (data) => client.post("/tickets/create", data),
  getMyTickets: () => getWithDedupe("/tickets/my-tickets"),
  replyTicket: (ticketId, text, options = {}) => {
    const { mediaUrl = "", mediaType = "", mimeType = "" } = options || {};
    return client.post(`/tickets/reply/${enc(ticketId)}`, { text, isAdmin: false, mediaUrl, mediaType, mimeType });
  },
  getFaqs: () => client.get("/public/faqs"),
  uploadMedia: (formData) => client.post("/media/upload", formData),

  // Experience sections (home / header pages) and hero config
  getExperienceSections: (params) => getWithDedupe("/experience", params, { ttl: TTL.MEDIUM }),
  getHeroConfig: (params, options = {}) => {
    const q = options.forceRefresh ? { ...params, _t: Date.now() } : params;
    return getWithDedupe("/experience/hero", q, { ttl: TTL.SHORT, ...options });
  },

  // Offers & coupons
  getOffers: () => getWithDedupe("/offers"),
  validateCoupon: (data) => client.post("/coupons/validate", data),
  getActiveCoupons: () => getWithDedupe("/coupons", { status: "active" }),

  // Maps (server-side geocoding)
  geocodeAddress: (address, params = {}) => client.get("/maps/geocode", { params: { address, ...params } }),
  geocodePlaceId: (placeId, params = {}) => client.get("/maps/geocode", { params: { placeId, ...params } }),
  // Address suggestions + place details (the web asks Google straight from the browser; the app asks the server).
  autocompletePlaces: (params) => client.get("/maps/autocomplete", { params }),
  getPlaceDetails: (placeId) => client.get("/maps/place", { params: { placeId } }),

  // Notifications & push
  getNotifications: (params) => client.get("/notifications", { params }),
  markNotificationsRead: () => client.patch("/notifications/read"),
  registerPushToken: (data) => client.post("/push/register", data),
  removePushToken: (data) => client.delete("/push/remove", { data }),

  // Shipping & hyperlocal pincodes
  checkShippingServiceability: (params) => getWithDedupe("/shipping/check-serviceability", params, { ttl: 60 * 1000 }),
  getLocalPincodes: () => getWithDedupe("/shipping/local-pincodes", {}, { ttl: 5 * 60 * 1000 }),
  validateCartDelivery: (data) => client.post("/shipping/validate-cart", data),

  // Stores
  getSellerStore: (identifier) => client.get(`/seller/store/${identifier}`),
};

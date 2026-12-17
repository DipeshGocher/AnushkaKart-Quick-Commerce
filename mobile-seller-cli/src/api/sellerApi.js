import client from "./client";

// One place for every seller API call. Paths, payloads and response shapes are the same as the web app
// (frontend/src/modules/seller/services/sellerApi.js). Files are sent as {uri,name,type} form fields.
export const sellerApi = {
  login: (data) => client.post("/seller/login", data),
  signup: (data) => client.post("/seller/signup", data, { timeout: 120000 }),
  signupCategories: () => client.get("/seller/signup-categories"),
  checkExists: (data) => client.post("/seller/check-exists", data),
  sendVerificationOtp: (data) => client.post("/seller/verification/send-otp", data),
  verifyVerificationOtp: (data) => client.post("/seller/verification/verify-otp", data),
  sendResetOtp: (data) => client.post("/seller/forgot-password/send-otp", data),
  verifyResetOtp: (data) => client.post("/seller/forgot-password/verify-otp", data),
  changePassword: (data) => client.post("/seller/change-password", data),
  resetPassword: (data) => client.post("/seller/reset-password", data),

  // Products
  getProducts: (params) => client.get("/products/seller/me", { params }),
  getProductById: (id) => client.get(`/products/${id}`),
  createProduct: (data) => client.post("/products", data, { timeout: 120000 }),
  updateProduct: (id, data) => client.put(`/products/${id}`, data, { timeout: 120000 }),
  deleteProduct: (id) => client.delete(`/products/${id}`),
  bulkDeleteProducts: (productIds) => client.post("/products/bulk-delete", { productIds }),
  // Bulk upload (Excel): the template comes back as bytes; the file is sent as multipart
  downloadProductTemplate: () => client.get("/products/bulk/template", { responseType: "arraybuffer" }),
  bulkPreviewProducts: (file) => {
    const f = new FormData();
    f.append("file", file);
    return client.post("/products/bulk/preview", f, { timeout: 120000 });
  },
  bulkCommitProducts: (file) => {
    const f = new FormData();
    f.append("file", file);
    return client.post("/products/bulk/commit", f, { timeout: 600000 });
  },

  // Categories / brands
  getCategories: (params) => client.get("/admin/categories", { params }),
  getCategoryTree: (params) => client.get("/admin/categories?tree=true", { params }),
  getBrands: (headerId) => client.get("/brands", { params: { headerId, _t: Date.now() } }),

  // Dashboard, orders, money
  getStats: (params) => client.get("/seller/stats", { params: typeof params === "object" ? params : { range: params } }),
  getOrders: (params) => client.get("/orders/seller-orders", { params }),
  updateOrderStatus: (orderId, data) => client.put(`/orders/status/${orderId}`, data),
  getEarnings: () => client.get("/seller/earnings"),
  getWalletSummary: () => client.get("/seller/wallet/summary"),
  getProfile: () => client.get("/seller/profile"),
  updateProfile: (data) => client.put("/seller/profile", data),

  // Stock
  adjustStock: (data) => client.post("/products/adjust-stock", data),
  getStockHistory: () => client.get("/products/stock-history"),
  updatePrices: (productId, data) => client.patch(`/products/${productId}/prices`, data),

  // Notifications
  getNotifications: () => client.get("/notifications"),
  markNotificationRead: (id) => client.put(`/notifications/${id}/read`),
  markAllNotificationsRead: () => client.put("/notifications/mark-all-read"),

  // Push
  registerPushToken: (data) => client.post("/push/register", data),
  removePushToken: (data) => client.delete("/push/remove", { data }),

  // Media upload (product photos, documents)
  uploadMedia: (formData) => client.post("/media/upload", formData, { timeout: 120000 }),

  // Money requests
  requestWithdrawal: (data) => client.post("/seller/request-withdrawal", data),

  // Returns
  getReturns: (params) => client.get("/orders/seller-returns", { params }),
  getReturnDetails: (orderId) => client.get(`/orders/${orderId}/returns`),
  approveReturn: (orderId, data) => client.put(`/orders/returns/${orderId}/approve`, data),
  rejectReturn: (orderId, data) => client.put(`/orders/returns/${orderId}/reject`, data),
  assignReturnDelivery: (orderId, data) => client.put(`/orders/returns/${orderId}/assign-delivery`, data),
  updateReturnQcStatus: (orderId, data) => client.put(`/orders/returns/${orderId}/qc`, data),

  // Courier (Shiprocket) fulfilment and reverse pickup
  processShiprocketOrder: (orderId) => client.post(`/shipping/shiprocket/process/${orderId}`),
  fulfillShiprocketOrder: (orderId) => client.post(`/shipping/shiprocket/fulfill/${orderId}`),
  scheduleShiprocketPickup: (orderId) => client.post(`/shipping/shiprocket/pickup/${orderId}`),
  getShiprocketLabel: (orderId) => client.get(`/shipping/shiprocket/label/${orderId}`),
  scheduleShiprocketReversePickup: (orderId) => client.post(`/shipping/shiprocket/reverse/pickup/${orderId}`),
  updateShiprocketReverseStatus: (orderId, data) => client.post(`/shipping/shiprocket/reverse/manual-status/${orderId}`, data),
  getShiprocketReverseLabel: (orderId) => client.get(`/shipping/shiprocket/reverse/label/${orderId}`),

  // Maps (server side key): shop location pin
  reverseGeocode: (params) => client.get("/maps/reverse-geocode", { params }),
  autocompletePlaces: (params) => client.get("/maps/autocomplete", { params }),
  getPlaceDetails: (placeId) => client.get("/maps/place", { params: { placeId } }),
  geocodeAddress: (address) => client.get("/maps/geocode", { params: { address } }),

  // Live tracking and routes
  getOrderRoute: (orderId, params) => client.get(`/orders/workflow/${orderId}/route`, { params }),
};

import client from "./client";

// One place for every delivery-partner API call. Paths, payloads and response shapes are the same as the web app
// (frontend/src/modules/delivery/services/deliveryApi.js). Files are sent as {uri,name,type} form fields.
export const deliveryApi = {
  sendLoginOtp: (data) => client.post("/delivery/send-login-otp", data),
  sendSignupOtp: (data) => client.post("/delivery/send-signup-otp", data),
  verifyOtp: (data) => client.post("/delivery/verify-otp", data),
  getProfile: () => client.get("/delivery/profile"),
  updateProfile: (data) => client.put("/delivery/profile", data),
  uploadDocument: (formData) => client.post("/delivery/upload-document", formData, { timeout: 120000 }),
  // the rider's own picture (an image, 5 MB at most)
  uploadProfilePhoto: (formData) => client.post("/delivery/profile-photo", formData, { timeout: 120000 }),
  deleteAccount: () => client.delete("/delivery/delete-account"),
  // one picture for the return-pickup proof (the server answers with its address)
  uploadMedia: (formData) => client.post("/media/upload", formData, { timeout: 120000 }),
  getStats: () => client.get("/delivery/stats"),
  getEarnings: (timeframe, date) => client.get("/delivery/earnings", { params: { timeframe, date } }),
  getCodCashSummary: () => client.get("/delivery/cod/summary"),
  payCodCashToAdmin: (data) => client.post("/delivery/cod/pay", data),
  getWalletSummary: () => client.get("/delivery/wallet/summary"),
  getOrderHistory: (params, config = {}) => client.get("/delivery/order-history", { params, ...config }),
  getAvailableOrders: (params = {}, config = {}) => client.get("/orders/available", { params, ...config }),
  acceptOrder: (orderId, idempotencyKey) =>
    client.put(`/orders/accept/${encodeURIComponent(String(orderId))}`, {}, { headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {} }),
  skipOrder: (orderId) => client.put(`/orders/skip/${encodeURIComponent(String(orderId))}`),
  postLocation: (body, config = {}) => client.post("/delivery/location", body, config),
  confirmPickup: (orderId, body) => client.post(`/orders/workflow/${orderId}/pickup/confirm`, body),
  markArrivedAtStore: (orderId, body) => client.post(`/orders/workflow/${orderId}/pickup/ready`, body),
  advanceDeliveryRiderUi: (orderId) => client.post(`/orders/workflow/${orderId}/rider/advance-ui`, {}),
  requestDeliveryOtp: (orderId, body) => client.post(`/orders/workflow/${orderId}/otp/request`, body),
  verifyDeliveryOtp: (orderId, body) => client.post(`/orders/workflow/${orderId}/otp/verify`, body),
  getOrderRoute: (orderId, params, config = {}) => client.get(`/orders/workflow/${orderId}/route`, { params, ...config }),
  getOrderDetails: (orderId) => client.get(`/orders/details/${encodeURIComponent(String(orderId))}`),
  getNotifications: (config = {}) => client.get("/notifications", config),
  markNotificationRead: (id) => client.put(`/notifications/${id}/read`),
  markAllNotificationsRead: () => client.put("/notifications/mark-all-read"),
  requestWithdrawal: (data) => client.post("/delivery/request-withdrawal", data),
  getWithdrawals: () => client.get("/delivery/withdrawals"),
  updateStatus: (orderId, data) => client.put(`/orders/status/${orderId}`, data),
  updateReturnStatus: (orderId, data) => client.put(`/orders/return-status/${orderId}`, data),
  acceptReturnPickup: (orderId) => client.put(`/orders/returns/${orderId}/accept-pickup`),
  rejectReturnPickup: (orderId) => client.put(`/orders/returns/${orderId}/reject-pickup`),
  requestReturnOtp: (orderId, body) => client.post(`/orders/workflow/${orderId}/return-otp/request`, body),
  verifyReturnOtp: (orderId, body) => client.post(`/orders/workflow/${orderId}/return-otp/verify`, body),
  uploadReturnPickupProof: (orderId, data) => client.post(`/orders/returns/${orderId}/pickup-proof`, data, { timeout: 120000 }),
  requestReturnDropOtp: (orderId, body) => client.post(`/orders/workflow/${orderId}/return-drop-otp/request`, body),
  verifyReturnDropOtp: (orderId, body) => client.post(`/orders/workflow/${orderId}/return-drop-otp/verify`, body),

  // SOS & Emergency Contacts
  triggerSOS: (data) => client.post("/delivery/sos/trigger", data),
  updateEmergencyContacts: (data) => client.put("/delivery/emergency-contacts", data),

  // Support & Tickets
  createTicket: (data) => client.post("/tickets/create", data),
  getMyTickets: () => client.get("/tickets/my-tickets"),
  replyToTicket: (id, data) => client.post(`/tickets/reply/${id}`, data),

  // public FAQ list for the profile page
  getFaqs: (params) => client.get("/public/faqs", { params }),

  // push (same endpoints for every role)
  registerPushToken: (data) => client.post("/push/register", data),
  removePushToken: (data) => client.delete("/push/remove", { data }),
};

import { io } from "socket.io-client";
import { SITE_URL } from "../config";
import { getToken } from "../auth/tokenStore";

// Port of core/services/orderSocket.js (customer events only). One shared Socket.IO connection, JWT in `auth`.
// Nothing is logged: the token and OTPs never go to the console.
let socket = null;

export function getOrderSocket() {
  const token = getToken();
  if (!token || !SITE_URL) return null;

  if (!socket) {
    const s = io(SITE_URL, {
      autoConnect: false,
      auth: { token },
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
    });
    s.on("connect", () => {
      if (Array.isArray(s._orderRooms)) s._orderRooms.forEach((roomId) => s.emit("join_order", roomId));
      if (Array.isArray(s._ticketRooms)) s._ticketRooms.forEach((roomId) => s.emit("join_ticket", roomId));
      if (s._registeredDeliveryId) s.emit("register_delivery", s._registeredDeliveryId);
    });
    socket = s;
    s.connect();
    return socket;
  }

  if (socket.auth?.token !== token) {
    socket.auth = { token };
    if (socket.connected) {
      socket.disconnect();
      socket.connect();
    } else {
      socket.connect();
    }
  } else if (socket.disconnected) {
    socket.connect();
  }
  return socket;
}

export function disconnectOrderSocket() {
  if (socket) {
    try {
      socket.removeAllListeners();
    } catch {
      // ignore
    }
    socket.disconnect();
    socket = null;
  }
}

export function joinOrderRoom(orderId) {
  const s = getOrderSocket();
  if (!s || !orderId) return;
  if (!Array.isArray(s._orderRooms)) s._orderRooms = [];
  if (!s._orderRooms.includes(orderId)) s._orderRooms.push(orderId);
  s.emit("join_order", orderId);
}

export function leaveOrderRoom(orderId) {
  const s = getOrderSocket();
  if (!s || !orderId) return;
  if (Array.isArray(s._orderRooms)) s._orderRooms = s._orderRooms.filter((id) => id !== orderId);
  s.emit("leave_order", orderId);
}

export function joinTicketRoom(ticketId) {
  const s = getOrderSocket();
  const id = String(ticketId || "").trim();
  if (!s || !id) return;
  if (!Array.isArray(s._ticketRooms)) s._ticketRooms = [];
  if (!s._ticketRooms.includes(id)) s._ticketRooms.push(id);
  s.emit("join_ticket", id);
}

export function leaveTicketRoom(ticketId) {
  const s = getOrderSocket();
  const id = String(ticketId || "").trim();
  if (!s || !id) return;
  if (Array.isArray(s._ticketRooms)) s._ticketRooms = s._ticketRooms.filter((rid) => rid !== id);
  s.emit("leave_ticket", id);
}

const listen = (event) => (handler) => {
  const s = getOrderSocket();
  if (!s || typeof handler !== "function") return () => {};
  s.on(event, handler);
  return () => s.off(event, handler);
};

export const onOrderStatusUpdate = listen("order:status:update");
export const onTicketMessage = listen("ticket:message");
export const onNotificationNew = listen("notification:new");
export const onCustomerOtp = listen("order:otp");
export const onReturnPickupOtp = listen("return:pickup:otp");
export const onReturnDropOtp = listen("return:drop:otp");
export const onDeliveryOtpGenerated = listen("delivery:otp:generated");
export const onDeliveryOtpValidated = listen("delivery:otp:validated");



// Delivery partner events (same names the web delivery layout listens to)
export function registerDeliveryRoom(deliveryId) {
  const s = getOrderSocket();
  if (!s || !deliveryId) return;
  s._registeredDeliveryId = deliveryId;
  s.emit("register_delivery", deliveryId);
}
export const onDeliveryBroadcast = listen("delivery:broadcast");
export const onDeliveryBroadcastWithdrawn = listen("delivery:broadcast:withdrawn");

import AsyncStorage from "@react-native-async-storage/async-storage";

// The web passes the checkout result to /payment through router state and sessionStorage ("pending_checkout_data").
// The app keeps it in memory and also in AsyncStorage, so a payment page that was killed in the background
// (the customer is in a UPI app) can still open.
const KEY = "pending_checkout_data";
let memory = null;

export const setCheckoutData = (data) => {
  memory = data;
  AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
};

export const getCheckoutData = async () => {
  if (memory) return memory;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    memory = raw ? JSON.parse(raw) : null;
  } catch {
    memory = null;
  }
  return memory;
};

export const getCheckoutDataSync = () => memory;

export const clearCheckoutData = () => {
  memory = null;
  AsyncStorage.removeItem(KEY).catch(() => {});
};

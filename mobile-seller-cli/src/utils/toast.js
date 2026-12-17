import { ToastAndroid, Platform, Alert } from "react-native";

// Replacement for the web's sonner toasts.
const show = (message) => {
  if (!message) return;
  if (Platform.OS === "android") ToastAndroid.show(String(message), ToastAndroid.LONG);
  else Alert.alert(String(message));
};
export const toast = { success: show, error: show, info: show };

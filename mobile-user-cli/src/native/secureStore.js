import * as Keychain from "react-native-keychain";

// Login token and push token live in the Android Keystore through react-native-keychain (one entry per key).
export async function getItemAsync(key) {
  const r = await Keychain.getGenericPassword({ service: key });
  return r ? r.password : null;
}
export async function setItemAsync(key, value) {
  await Keychain.setGenericPassword(key, String(value), { service: key });
}
export async function deleteItemAsync(key) {
  await Keychain.resetGenericPassword({ service: key });
}

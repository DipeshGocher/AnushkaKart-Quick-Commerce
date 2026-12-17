import { PermissionsAndroid, Platform } from "react-native";
import { launchCamera, launchImageLibrary } from "react-native-image-picker";

// Same shape the screens already read: { canceled, assets: [{ uri, fileName, mimeType, fileSize }] }.
const toResult = (res) => {
  if (!res || res.didCancel) return { canceled: true, assets: [] };
  if (res.errorCode) {
    const err = new Error(res.errorMessage || res.errorCode);
    err.code = res.errorCode;
    throw err;
  }
  const assets = (res.assets || []).map((a) => ({ uri: a.uri, fileName: a.fileName, mimeType: a.type, fileSize: a.fileSize }));
  return { canceled: assets.length === 0, assets };
};

// The Android photo picker needs no storage permission.
export async function launchImageLibraryAsync({ allowsMultipleSelection, selectionLimit = 1, quality = 0.8 } = {}) {
  const res = await launchImageLibrary({ mediaType: "photo", selectionLimit: allowsMultipleSelection ? selectionLimit : 1, quality });
  return toResult(res);
}

// Camera permission is asked the first time the camera is used.
export async function requestCameraPermissionsAsync() {
  if (Platform.OS !== "android") return { granted: true };
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
  return { granted: result === PermissionsAndroid.RESULTS.GRANTED, canAskAgain: result !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN };
}

export async function launchCameraAsync({ quality = 0.8 } = {}) {
  const res = await launchCamera({ mediaType: "photo", quality, saveToPhotos: false });
  return toResult(res);
}

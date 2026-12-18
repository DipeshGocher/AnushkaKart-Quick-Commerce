import * as ImagePicker from "../native/imagePicker";

// A sheet / dialog that was just closed needs a moment to leave the screen before the camera or gallery opens.
// Opening the picker while a Modal is still closing can leave a dim, untouchable layer on top of the page.
export const settle = (ms = 550) => new Promise((resolve) => setTimeout(resolve, ms));

// Replacement for <input type="file" accept="image/*" multiple>. The Android photo picker needs no permission.
// Returns [{ uri, name, type, size }] (only images, each under maxBytes), or [].
export async function pickImages({ limit = 5, maxBytes = 10 * 1024 * 1024 } = {}) {
  await settle();
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 0.8,
  });
  if (result.canceled) return [];
  const out = [];
  const tooBig = [];
  (result.assets || []).slice(0, limit).forEach((a, i) => {
    const type = a.mimeType || "image/jpeg";
    if (!String(type).startsWith("image/")) return;
    if (a.fileSize && a.fileSize > maxBytes) {
      tooBig.push(a.fileName || `photo ${i + 1}`);
      return;
    }
    const ext = type.split("/")[1] || "jpg";
    out.push({ uri: a.uri, name: a.fileName || `photo-${Date.now()}-${i}.${ext}`, type, size: a.fileSize || 0 });
  });
  out.tooBig = tooBig;
  return out;
}

// A picked photo as a multipart field (React Native's FormData takes {uri,name,type}).
export const fileField = (file) => ({ uri: file.uri, name: file.name, type: file.type });

// Replacement for <input type="file" accept="image/*" capture="environment">: open the camera (permission is asked
// the first time). Returns one photo like pickImages, or null (cancelled, denied or too big).
export async function takePhoto({ maxBytes = 10 * 1024 * 1024 } = {}) {
  await settle();
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    const err = new Error("camera-denied");
    err.code = "camera-denied";
    throw err;
  }
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
  if (result.canceled) return null;
  const a = result.assets?.[0];
  if (!a) return null;
  if (a.fileSize && a.fileSize > maxBytes) {
    const err = new Error("too-big");
    err.code = "too-big";
    throw err;
  }
  const type = a.mimeType || "image/jpeg";
  const ext = type.split("/")[1] || "jpg";
  return { uri: a.uri, name: a.fileName || `photo-${Date.now()}.${ext}`, type, size: a.fileSize || 0 };
}

import * as FileSystem from "../native/files";
import * as Sharing from "../native/sharing";

// "Save QR to gallery" of the web: the QR picture goes to the phone's share sheet (save / send to a UPI app).
export async function shareQrPng(base64Png, name) {
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, base64Png, { encoding: FileSystem.EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone.");
  await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Payment QR" });
}

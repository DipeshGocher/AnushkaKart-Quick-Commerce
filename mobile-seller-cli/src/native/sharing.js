import Share from "react-native-share";

// Opens the Android share sheet for a file (PDF / PNG) that is already on the phone.
export const isAvailableAsync = async () => true;
export async function shareAsync(uri, options = {}) {
  try {
    await Share.open({
      url: String(uri).startsWith("file://") ? uri : `file://${uri}`,
      type: options.mimeType,
      title: options.dialogTitle,
      failOnCancel: false,
    });
  } catch (e) {
    // closing the share sheet is not an error
    if (!/cancel|dismiss/i.test(String(e?.message || e))) throw e;
  }
}

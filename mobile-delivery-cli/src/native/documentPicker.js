import { errorCodes, isErrorWithCode, keepLocalCopy, pick } from "@react-native-documents/picker";

// Same call the screens used before: getDocumentAsync({ type, copyToCacheDirectory }) -> { canceled, assets: [{ uri, name, mimeType, size }] }.
export async function getDocumentAsync({ type, copyToCacheDirectory = true } = {}) {
  const mime = Array.isArray(type) ? type : type ? [type] : ["*/*"];
  let picked;
  try {
    picked = await pick({ type: mime, allowMultiSelection: false });
  } catch (e) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return { canceled: true, assets: [] };
    throw e;
  }
  const f = picked?.[0];
  if (!f) return { canceled: true, assets: [] };
  let uri = f.uri;
  if (copyToCacheDirectory) {
    try {
      const [copy] = await keepLocalCopy({ files: [{ uri: f.uri, fileName: f.name || `file-${Date.now()}` }], destination: "cachesDirectory" });
      if (copy?.status === "success" && copy.localUri) uri = copy.localUri;
    } catch {
      // the original content:// address can still be uploaded
    }
  }
  return { canceled: false, assets: [{ uri, name: f.name, mimeType: f.type, size: f.size }] };
}

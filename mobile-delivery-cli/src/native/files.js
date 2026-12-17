import RNFS from "@dr.pogodin/react-native-fs";

// Only what the QR share needs: write a base64 file into the cache folder and give back its path.
export const cacheDirectory = `file://${RNFS.CachesDirectoryPath}/`;
export const EncodingType = { Base64: "base64", UTF8: "utf8" };
export async function writeAsStringAsync(uri, contents, options = {}) {
  const path = String(uri).replace(/^file:\/\//, "");
  await RNFS.writeFile(path, contents, options.encoding === "base64" ? "base64" : "utf8");
}

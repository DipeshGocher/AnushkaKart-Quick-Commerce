import { generatePDF } from "react-native-html-to-pdf";

// HTML -> PDF file in the app cache. Same call the invoice / EMI / legal PDFs made before: printToFileAsync({ html, width, height }).
// (react-native-html-to-pdf 1.x exports generatePDF; there is no default export / .convert on the package.)
export async function printToFileAsync({ html, width, height } = {}) {
  const fileName = `doc_${Date.now()}`;
  const options = { html, fileName, base64: false };
  if (width) options.width = Math.round(width);
  if (height) options.height = Math.round(height);
  const res = await generatePDF(options);
  if (!res?.filePath) throw new Error("Could not create the PDF");
  return { uri: res.filePath.startsWith("file://") ? res.filePath : `file://${res.filePath}` };
}

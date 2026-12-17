import Clipboard from "@react-native-clipboard/clipboard";

export const setStringAsync = async (text) => {
  Clipboard.setString(String(text ?? ""));
  return true;
};
export const getStringAsync = () => Clipboard.getString();

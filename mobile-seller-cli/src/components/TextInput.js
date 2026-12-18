import { TextInput as RNTextInput } from "react-native";

// Android puts the text of a fixed-height input at the top (looks cut / shifted up). Centre it; multiline stays at the top.
export default function TextInput({ style, multiline, ...rest }) {
  return <RNTextInput multiline={multiline} {...rest} style={[{ textAlignVertical: multiline ? "top" : "center" }, style]} />;
}

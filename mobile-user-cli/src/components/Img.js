import { memo } from "react";
import { Image as RNImage } from "react-native";

// Same props the screens already pass (source, style, contentFit "cover" | "contain" | "fill" | "none" | "scale-down", onError, onLoad).
// Strings are treated as URLs. transition / recyclingKey / placeholder are not needed on the native Image.
const RESIZE = { cover: "cover", contain: "contain", fill: "stretch", none: "center", "scale-down": "contain" };

function ImgBase({ source, contentFit = "cover", transition, recyclingKey, placeholder, ...rest }) {
  const src = typeof source === "string" ? { uri: source } : source;
  return <RNImage source={src} resizeMode={RESIZE[contentFit] || "cover"} {...rest} />;
}

export const Image = memo(ImgBase);
export default Image;

import { useEffect, useState } from "react";
import { View } from "react-native";
import { Image } from "./Img";
import { User } from "lucide-react-native";
import { colors } from "../theme";

// The rider's round picture. With no photo (or one that cannot load) it shows a plain person icon,
// never a broken-image symbol.
export default function RiderAvatar({ src, size = 48, iconSize = 28, style }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const box = { width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: colors.slate100 };
  if (!src || failed) {
    return (
      <View style={[box, { alignItems: "center", justifyContent: "center" }, style]} accessibilityLabel="Profile">
        <User size={iconSize} color={colors.slate400} />
      </View>
    );
  }
  return (
    <View style={[box, style]}>
      <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="cover" onError={() => setFailed(true)} />
    </View>
  );
}

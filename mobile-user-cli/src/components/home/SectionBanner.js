import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Image } from "../Img";

// One banner (full width, shows the whole picture in its own shape).
export function SectionBanner({ source, onPress, width }) {
  const [ratio, setRatio] = useState(2.4);
  return (
    <Pressable onPress={onPress} style={[styles.banner, width ? { width } : null, { aspectRatio: ratio }]}>
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        onLoad={(e) => {
          const w = e?.source?.width;
          const h = e?.source?.height;
          if (w && h) setRatio(w / h);
        }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { width: "100%", borderRadius: 16, overflow: "hidden", backgroundColor: "#fff", borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
});

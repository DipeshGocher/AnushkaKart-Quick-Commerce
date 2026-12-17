import { useState } from "react";
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from "react-native";
import { Image } from "../components/Img";
import { Plus, X } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { pickImages, fileField } from "../utils/pickImages";
import { colors, fonts } from "../theme";

// Port of shared/components/ProofImagePicker.jsx: pick up to `max` photos, upload each to /media/upload,
// report their URLs. No base64 fallback: the server accepts real image URLs only.
export const uploadProofImage = async (file) => {
  const formData = new FormData();
  formData.append("file", fileField(file));
  const res = await customerApi.uploadMedia(formData);
  return res.data?.result?.url || res.data?.data?.url || res.data?.url || "";
};

export default function ProofImagePicker({ images, onChange, max = 5, onError, label = "Photos" }) {
  const [uploading, setUploading] = useState(false);

  const add = async () => {
    if (uploading) return;
    const slots = Math.max(0, max - images.length);
    if (!slots) return;
    let picked = [];
    try {
      picked = await pickImages({ limit: slots });
    } catch {
      onError?.("Could not open your photos.");
      return;
    }
    if (!picked.length) return;
    setUploading(true);
    const urls = [];
    try {
      for (const file of picked) {
        try {
          const url = await uploadProofImage(file);
          if (url) urls.push(url);
          else onError?.("Image upload failed. Please try again.");
        } catch (err) {
          onError?.(err?.response?.data?.message || "Image upload failed. Please try again.");
        }
      }
    } finally {
      if (urls.length) onChange([...images, ...urls].slice(0, max));
      setUploading(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>
        {label.toUpperCase()} <Text style={{ fontFamily: fonts.medium, color: colors.slate400 }}>({images.length}/{max})</Text>
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {images.map((url, i) => (
          <View key={url + i} style={styles.thumb}>
            <Image source={{ uri: url }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            <Pressable onPress={() => onChange(images.filter((_, idx) => idx !== i))} style={styles.x} accessibilityLabel="Remove photo">
              <X size={12} color="#fff" />
            </Pressable>
          </View>
        ))}
        {images.length < max && (
          <Pressable onPress={add} disabled={uploading} style={[styles.add, uploading && { opacity: 0.6 }]} accessibilityLabel="Add photo">
            {uploading ? <ActivityIndicator size="small" color={colors.slate400} /> : <Plus size={18} color={colors.slate400} />}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500, letterSpacing: 1.2 },
  thumb: { width: 64, height: 64, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200 },
  x: { position: "absolute", top: 2, right: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  add: { width: 64, height: 64, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate300, alignItems: "center", justifyContent: "center" },
});

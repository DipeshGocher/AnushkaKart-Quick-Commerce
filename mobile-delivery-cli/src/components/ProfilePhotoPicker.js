import { Pressable, StyleSheet, Text, View } from "react-native";
import { Camera } from "lucide-react-native";
import RiderAvatar from "./RiderAvatar";
import { colors, fonts } from "../theme";

// The round picture on Personal Details. The camera button shows only while the rider is editing.
export default function ProfilePhotoPicker({ src, isEditing, hasNewPhoto, disabled, onPress }) {
  return (
    <View style={{ alignItems: "center" }}>
      <View>
        <View style={s.ring}>
          <RiderAvatar src={src} size={88} iconSize={40} />
        </View>
        {isEditing ? (
          <Pressable onPress={onPress} disabled={disabled} style={[s.cam, disabled && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel="Change profile photo">
            <Camera size={15} color="#fff" />
          </Pressable>
        ) : null}
      </View>
      {isEditing ? <Text style={s.hint}>{hasNewPhoto ? "New picture chosen. Press Save to keep it." : "Tap the camera to choose a picture from your phone."}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  ring: { width: 96, height: 96, borderRadius: 48, padding: 4, backgroundColor: "#fff", borderWidth: 1, borderColor: "rgba(102,102,255,0.2)", elevation: 3 },
  cam: { position: "absolute", right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff", elevation: 3 },
  hint: { marginTop: 8, fontFamily: fonts.medium, fontSize: 12, color: "#6B7280", textAlign: "center" },
});

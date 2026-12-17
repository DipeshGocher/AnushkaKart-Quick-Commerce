import { Pressable, Text, ActivityIndicator, StyleSheet, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { ArrowRight } from "lucide-react-native";
import { colors, fonts, radius } from "../theme";

// The gradient brand button used on the auth screens.
export default function PrimaryButton({ label, onPress, disabled, loading }) {
  const off = disabled || loading;
  return (
    // No opacity + elevation here: on Android a see-through view with a shadow draws a white band across the button.
    // The disabled look is a lighter solid gradient instead.
    <Pressable onPress={onPress} disabled={off}>
      <LinearGradient
        colors={off ? ["#BDBDFF", "#B7B7FF", "#B1B1F7"] : ["#7777FF", "#6666FF", "#5555EE"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.btn}
      >
        {loading ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <View style={styles.row}>
            <Text style={styles.text}>{label}</Text>
            <ArrowRight size={16} color={colors.white} />
          </View>
        )}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { borderRadius: radius.xxl - 8, paddingVertical: 14, paddingHorizontal: 24, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontFamily: fonts.bold, color: colors.white, fontSize: 14 },
});

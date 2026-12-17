import { Pressable, Text, ActivityIndicator, StyleSheet, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { ArrowRight } from "lucide-react-native";
import { colors, fonts, radius } from "../theme";

// The gradient brand button used on the auth screens.
export default function PrimaryButton({ label, onPress, disabled, loading }) {
  const off = disabled || loading;
  return (
    <Pressable onPress={onPress} disabled={off} style={({ pressed }) => [{ opacity: off ? 0.5 : pressed ? 0.92 : 1 }]}>
      <LinearGradient colors={["#7777FF", "#6666FF", "#5555EE"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.btn}>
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
  btn: { borderRadius: radius.xxl - 8, paddingVertical: 14, paddingHorizontal: 24, alignItems: "center", justifyContent: "center", shadowColor: "#6666FF", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontFamily: fonts.bold, color: colors.white, fontSize: 14 },
});

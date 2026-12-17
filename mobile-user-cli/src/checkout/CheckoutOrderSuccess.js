import { useEffect, useRef } from "react";
import { Modal, View, Text, Animated, Easing, StyleSheet } from "react-native";
import { Check } from "lucide-react-native";
import { colors, fonts } from "../theme";

// Port of customer/pages/checkout/components/CheckoutOrderSuccess.jsx: full screen "Order placed" with a 2.5 s bar.
export default function CheckoutOrderSuccess({ orderId, show }) {
  const scale = useRef(new Animated.Value(0.5)).current;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!show) return;
    scale.setValue(0.5);
    progress.setValue(0);
    Animated.spring(scale, { toValue: 1, damping: 12, useNativeDriver: true }).start();
    Animated.timing(progress, { toValue: 1, duration: 2500, easing: Easing.linear, useNativeDriver: false }).start();
  }, [show, scale, progress]);

  if (!show) return null;
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <Modal visible transparent={false} animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.root}>
        <Animated.View style={[styles.circle, { transform: [{ scale }] }]}>
          <Check size={48} strokeWidth={4} color={colors.primary} />
        </Animated.View>
        <Text style={styles.title}>Order placed</Text>
        <Text style={styles.body}>
          #{String(orderId || "").slice(-6)} — waiting for the seller to accept (60s). If they don't, the order will cancel automatically.
          {"\n"}Redirecting to order details…
        </Text>
        <View style={styles.track}>
          <Animated.View style={[styles.bar, { width }]} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", padding: 24 },
  circle: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.brand100, alignItems: "center", justifyContent: "center", marginBottom: 24 },
  title: { fontFamily: fonts.black, fontSize: 30, color: colors.slate800, marginBottom: 8 },
  body: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500, textAlign: "center", marginBottom: 32, lineHeight: 21 },
  track: { width: 192, height: 6, borderRadius: 3, backgroundColor: colors.brand100, overflow: "hidden" },
  bar: { height: 6, backgroundColor: colors.primary },
});

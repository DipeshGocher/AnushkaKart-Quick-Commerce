import { useEffect } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Stop, Ellipse, Line, Path, Rect, Circle, Text as SvgText } from "react-native-svg";
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, Easing } from "react-native-reanimated";
import { ShoppingBag, ArrowRight } from "lucide-react-native";
import { fonts } from "../theme";

// Port of customer/components/shared/EmptyCartAnimation.jsx: red basket with a swinging handle, floating and a
// ground shadow, "EMPTY CART" on the basket, and the "Start Shopping" button.
const W = 288;
const H = 216; // viewBox 360 x 270 scaled by 0.8
const loop = (to, duration) => withRepeat(withTiming(to, { duration, easing: Easing.inOut(Easing.quad) }), -1, true);

export default function EmptyCartAnimation({ onActionClick }) {
  const float = useSharedValue(0);
  const swing = useSharedValue(34);
  const shadow = useSharedValue(1);
  const spark1 = useSharedValue(0.2);
  const spark2 = useSharedValue(0.3);

  useEffect(() => {
    float.value = loop(-12, 1100);
    swing.value = loop(-30, 1100);
    shadow.value = loop(0.82, 1100);
    spark1.value = loop(0.9, 1400);
    spark2.value = loop(1, 1550);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: float.value }] }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${swing.value}deg` }] }));
  const shadowStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: shadow.value }], opacity: 0.28 + (shadow.value - 0.82) * (0.27 / 0.18) }));
  const s1 = useAnimatedStyle(() => ({ opacity: spark1.value }));
  const s2 = useAnimatedStyle(() => ({ opacity: spark2.value }));
  const layer = { position: "absolute", left: 0, top: 0, width: W, height: H };

  return (
    <View style={styles.wrap}>
      <View style={{ width: W, height: H, marginBottom: 16 }}>
        <Animated.View style={[layer, shadowStyle]}>
          <Svg width={W} height={H} viewBox="0 0 360 270">
            <Ellipse cx="180" cy="246" rx="88" ry="10" fill="#CBD5E1" />
          </Svg>
        </Animated.View>
        <Animated.View style={[layer, floatStyle]}>
          {/* swinging handle (pivot = hinge of the basket rim) */}
          <Animated.View style={[layer, { transformOrigin: "50% 47.4%" }, handleStyle]}>
            <Svg width={W} height={H} viewBox="0 0 360 270">
              <Line x1="180" y1="128" x2="216" y2="34" stroke="#FF3838" strokeWidth="24" strokeLinecap="round" />
              <Line x1="181" y1="118" x2="213" y2="40" stroke="#FF6B6B" strokeWidth="7" strokeLinecap="round" opacity={0.6} />
            </Svg>
          </Animated.View>
          <Svg width={W} height={H} viewBox="0 0 360 270" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="basketGradient" x1="180" y1="120" x2="180" y2="225" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#FF3F3F" />
                <Stop offset="1" stopColor="#FA3434" />
              </LinearGradient>
            </Defs>
            <Path d="M 80 126 L 98 206 C 101 216 110 223 121 223 L 239 223 C 250 223 259 216 262 206 L 280 126 Z" fill="url(#basketGradient)" />
            <Rect x="62" y="113" width="236" height="26" rx="13" fill="#FF3838" />
            <Rect x="76" y="116" width="208" height="4" rx="2" fill="#FFA3A3" opacity={0.45} />
            <Circle cx="180" cy="126" r="7" fill="#D62828" opacity={0.85} />
            <Circle cx="180" cy="126" r="3.5" fill="#FFFFFF" opacity={0.9} />
            <SvgText x="180" y="183" textAnchor="middle" alignmentBaseline="middle" fill="#FFFFFF" fontSize="23" fontWeight="900" letterSpacing="0.9">
              EMPTY CART
            </SvgText>
          </Svg>
        </Animated.View>
        <Animated.View style={[layer, s1]} pointerEvents="none">
          <Svg width={W} height={H} viewBox="0 0 360 270">
            <Path d="M 55 96 L 57 103 L 64 105 L 57 107 L 55 114 L 53 107 L 46 105 L 53 103 Z" fill="#FF9800" />
          </Svg>
        </Animated.View>
        <Animated.View style={[layer, s2]} pointerEvents="none">
          <Svg width={W} height={H} viewBox="0 0 360 270">
            <Path d="M 305 86 L 307 93 L 314 95 L 307 97 L 305 104 L 303 97 L 296 95 L 303 93 Z" fill="#FFB74D" />
          </Svg>
        </Animated.View>
      </View>
      <Text style={styles.title}>Your Cart is Empty</Text>
      <Text style={styles.sub}>Looks like you haven't added anything to your cart yet. Explore all categories to start shopping!</Text>
      <Pressable onPress={onActionClick} style={styles.btn}>
        <ShoppingBag size={20} color="#FFFFFF" />
        <Text style={styles.btnText}>Start Shopping</Text>
        <ArrowRight size={16} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", paddingVertical: 24, paddingHorizontal: 16 },
  title: { fontSize: 24, fontFamily: fonts.black, color: "#0F172A", letterSpacing: -0.4, marginBottom: 8 },
  sub: { fontSize: 12, fontFamily: fonts.medium, color: "#64748B", textAlign: "center", maxWidth: 300, lineHeight: 19, marginBottom: 28 },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 32, paddingVertical: 14, borderRadius: 16, backgroundColor: "#2875E8", elevation: 4, shadowColor: "#2875E8", shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  btnText: { fontSize: 14, fontFamily: fonts.extrabold, color: "#FFFFFF" },
});

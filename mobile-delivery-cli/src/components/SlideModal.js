import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, StyleSheet, useWindowDimensions } from "react-native";

// Bottom sheet window in ONE Modal. A transparent Modal with animationType="slide" slides its whole content including the
// dark backdrop (a black band rises before the sheet). Here the Modal has no animation of its own: the dim layer only
// fades and the content slides up, so the backdrop of the sheet itself must be "transparent".
// The Modal stays mounted for the short closing animation, then unmounts.
export default function SlideModal({ visible, dim = "rgba(0,0,0,0.5)", children, onRequestClose, ...rest }) {
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(!!visible);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else {
      Animated.timing(progress, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onRequestClose} {...rest}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: dim, opacity: progress }]} />
      <Animated.View style={{ flex: 1, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] }}>{children}</Animated.View>
    </Modal>
  );
}

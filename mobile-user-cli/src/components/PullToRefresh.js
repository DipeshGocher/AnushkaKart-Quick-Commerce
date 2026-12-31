import { useCallback, useEffect, useMemo, useRef } from "react";
import { View, ScrollView, StyleSheet } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Loader } from "lucide-react-native";
import { HOLD, TRIGGER, pullDistance, shouldRefresh } from "./pullMath";

// Pull the page down with a finger: the page moves down, a spinner turns in the gap under the header, and the
// page is read again (like Flipkart). Android's own RefreshControl only floats a circle over the page.
const MIN_SPIN_MS = 700; // long enough to be seen
const MAX_SPIN_MS = 12000; // never spin for ever

export default function PullToRefresh({ onRefresh, onScroll, children, color = "#2874f0", ...scrollProps }) {
  const pull = useSharedValue(0);
  const turn = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const startY = useSharedValue(0);
  const pulling = useSharedValue(false);
  const busy = useSharedValue(false);
  const alive = useRef(true);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    turn.value = 0;
    turn.value = withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1);
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    try {
      await Promise.race([Promise.all([refresh.current(), wait(MIN_SPIN_MS)]), wait(MAX_SPIN_MS)]);
    } catch {
      // the page shows its own error
    }
    if (!alive.current) return;
    cancelAnimation(turn);
    pull.value = withTiming(0, { duration: 220 });
    busy.value = false;
  }, [busy, pull, turn]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetY(12) // only a downward drag
      .failOffsetY(-12)
      .failOffsetX([-24, 24]) // sideways drags belong to the banner slider
      .onStart(() => {
        pulling.value = false;
      })
      .onUpdate((e) => {
        if (busy.value) return;
        if (scrollY.value > 1) {
          pulling.value = false;
          pull.value = 0;
          return;
        }
        // measure from where the page reached the top, not from where the finger went down
        if (!pulling.value) {
          pulling.value = true;
          startY.value = e.translationY;
        }
        pull.value = pullDistance(e.translationY - startY.value);
      })
      .onFinalize(() => {
        if (busy.value || !pulling.value) return;
        pulling.value = false;
        if (shouldRefresh(pull.value)) {
          busy.value = true;
          pull.value = withTiming(HOLD, { duration: 160 });
          scheduleOnRN(run);
        } else {
          pull.value = withTiming(0, { duration: 180 });
        }
      });
    return Gesture.Simultaneous(pan, Gesture.Native());
  }, [busy, pull, pulling, run, scrollY, startY]);

  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pull.value / TRIGGER),
    transform: [{ rotate: `${busy.value ? turn.value : pull.value * 4}deg` }],
  }));

  const handleScroll = useCallback(
    (e) => {
      scrollY.value = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll, scrollY],
  );

  return (
    <View style={styles.root}>
      <View style={styles.gap} pointerEvents="none">
        <Animated.View style={iconStyle}>
          <Loader size={26} color={color} />
        </Animated.View>
      </View>
      <Animated.View style={[styles.page, pageStyle]}>
        <GestureDetector gesture={gesture}>
          <ScrollView {...scrollProps} onScroll={handleScroll} scrollEventThrottle={16} overScrollMode="never">
            {children}
          </ScrollView>
        </GestureDetector>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
  gap: { position: "absolute", left: 0, right: 0, top: 0, height: HOLD, alignItems: "center", justifyContent: "center" },
  page: { flex: 1, backgroundColor: "#fff" },
});

import { useCallback, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft } from "lucide-react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "../navigation/router";
import { customerApi } from "../api/customerApi";
import { buildOrderTimeline, formatLongDate, formatLongDateTime } from "./orderTimeline";
import { colors, fonts } from "../theme";

// The full "all updates" page of one order (Flipkart style): every step from placed to delivered / cancelled,
// each with its date and time, joined by a line.
export default function OrderUpdatesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams();
  const orderId = String(id || "");
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // fresh every time the page is shown (the status may have moved on)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      customerApi
        .getOrderDetails(orderId)
        .then((r) => {
          if (!alive) return;
          setOrder(r.data?.result || null);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true))
        .finally(() => alive && setLoading(false));
      return () => {
        alive = false;
      };
    }, [orderId]),
  );

  const timeline = useMemo(() => (order ? buildOrderTimeline(order) : null), [order]);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(`/orders/${orderId}`));

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={goBack} hitSlop={10} accessibilityLabel="Back" style={{ padding: 6, marginLeft: -6 }}>
          <ArrowLeft size={24} color={colors.slate800} />
        </Pressable>
        <Text style={styles.title}>Order updates</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.brand600} />
        </View>
      ) : !timeline ? (
        <View style={styles.center}>
          <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.slate500 }}>{failed ? "Could not load the updates. Please try again." : "Order not found."}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: insets.bottom + 40 }}>
          {timeline.stages.map((stage, si) => {
            const last = si === timeline.stages.length - 1;
            return (
              <View key={stage.key} style={styles.stageRow}>
                <View style={styles.rail}>
                  <View style={[styles.dot, { backgroundColor: stage.color }]} />
                  {!last && <View style={[styles.line, { backgroundColor: stage.color }]} />}
                </View>
                <View style={{ flex: 1, paddingBottom: last ? 0 : 22 }}>
                  <Text style={styles.stageTitle}>
                    {stage.title}
                    {stage.at ? <Text style={styles.stageDate}>{`  ${formatLongDate(stage.at)}`}</Text> : null}
                  </Text>
                  {stage.events.map((ev, i) => (
                    <View key={i} style={{ marginTop: i === 0 ? 8 : 10 }}>
                      <Text style={[styles.evText, ev.plain && styles.evPlain]}>{ev.text}</Text>
                      {ev.sub ? <Text style={styles.evSub}>{ev.sub}</Text> : null}
                      {ev.at ? <Text style={styles.evTime}>{formatLongDateTime(ev.at)}</Text> : null}
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#fff" },
  title: { fontFamily: fonts.bold, fontSize: 17, color: colors.slate800 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  stageRow: { flexDirection: "row", gap: 14 },
  rail: { width: 14, alignItems: "center" },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 4 },
  line: { width: 2, flex: 1, marginTop: 2 },
  stageTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.slate900 },
  stageDate: { fontFamily: fonts.regular, fontSize: 13, color: colors.slate500 },
  evText: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.slate800, lineHeight: 19 },
  evPlain: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate900 },
  evSub: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.slate600, marginTop: 1 },
  evTime: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate400, marginTop: 2 },
});

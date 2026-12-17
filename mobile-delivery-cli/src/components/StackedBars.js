import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { G, Rect } from "react-native-svg";
import { fonts } from "../theme";

// Two-series stacked bar chart (web: recharts BarChart with earnings + incentives). `data` = [{ name, earnings, incentives }]
export default function StackedBars({ data, height = 144, barWidth = 10 }) {
  const [w, setW] = useState(0);
  const list = Array.isArray(data) ? data : [];
  const chartH = height - 22;
  const max = Math.max(1, ...list.map((d) => (Number(d.earnings) || 0) + (Number(d.incentives) || 0)));
  const slot = list.length ? w / list.length : 0;
  return (
    <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <>
          <Svg width={w} height={chartH}>
            {list.map((d, i) => {
              const e = Number(d.earnings) || 0;
              const inc = Number(d.incentives) || 0;
              const eh = (e / max) * chartH;
              const ih = (inc / max) * chartH;
              const x = slot * i + (slot - barWidth) / 2;
              return (
                <G key={i}>
                  {eh > 0 ? <Rect x={x} y={chartH - eh} width={barWidth} height={eh} fill="#dcfce7" rx={ih > 0 ? 0 : 4} /> : null}
                  {ih > 0 ? <Rect x={x} y={chartH - eh - ih} width={barWidth} height={ih} fill="#86efac" rx={4} /> : null}
                </G>
              );
            })}
          </Svg>
          <View style={s.labels}>
            {list.map((d, i) => (
              <Text key={i} style={[s.label, { width: slot }]} numberOfLines={1}>{d.name}</Text>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  labels: { flexDirection: "row", height: 22, alignItems: "flex-end" },
  label: { textAlign: "center", fontFamily: fonts.semibold, fontSize: 10, color: "#94a3b8" },
});

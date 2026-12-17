import { useState } from "react";
import { Text as RNText, View } from "react-native";
import Svg, { Defs, G, LinearGradient, Line, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import { colors, fonts } from "../theme";

// Charts drawn with SVG (the web uses recharts). Same look: soft grid, brand colour, ₹ axis labels.

const fmt = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

// Smooth line with a gradient fill underneath. data: [{ name, value }]
export function AreaChart({ data, max, height = 220, stroke = colors.primary, format = fmt }) {
  const [w, setW] = useState(0);
  const padL = 56;
  const padR = 12;
  const padT = 10;
  const padB = 26;
  const ih = height - padT - padB;
  const iw = Math.max(0, w - padL - padR);
  const n = data.length;
  const x = (i) => padL + (n <= 1 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v) => padT + ih - (Math.min(v, max) / max) * ih;

  // monotone-ish smoothing with cubic curves
  let line = "";
  data.forEach((d, i) => {
    const px = x(i);
    const py = y(d.value);
    if (i === 0) line = `M${px},${py}`;
    else {
      const cx = (x(i - 1) + px) / 2;
      line += ` C${cx},${y(data[i - 1].value)} ${cx},${py} ${px},${py}`;
    }
  });
  const area = n ? `${line} L${x(n - 1)},${padT + ih} L${x(0)},${padT + ih} Z` : "";
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="5%" stopColor={stroke} stopOpacity={0.4} />
              <Stop offset="95%" stopColor={stroke} stopOpacity={0.05} />
            </LinearGradient>
          </Defs>
          {ticks.map((t) => {
            const gy = padT + ih - t * ih;
            return (
              <G key={t}>
                <Line x1={padL} x2={w - padR} y1={gy} y2={gy} stroke="#F1F5F9" strokeWidth={1} strokeDasharray="3 3" />
                <SvgText x={padL - 8} y={gy + 4} fontSize={10} fontWeight="600" fill="#475569" textAnchor="end">
                  {format(Math.round(max * t))}
                </SvgText>
              </G>
            );
          })}
          {area ? <Path d={area} fill="url(#grad)" /> : null}
          {line ? <Path d={line} stroke={stroke} strokeWidth={2} fill="none" /> : null}
          {data.map((d, i) => (
            <SvgText key={`${d.name}-${i}`} x={x(i)} y={height - 8} fontSize={10} fontWeight="600" fill="#475569" textAnchor="middle">
              {d.name}
            </SvgText>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

// Horizontal bars. data: [{ label, value }]
export function HBarChart({ data, color = "#6366F1", barHeight = 18, gap = 14 }) {
  const [w, setW] = useState(0);
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0
        ? data.map((d) => {
            const labelW = Math.min(115, w * 0.4);
            const bw = Math.max(2, ((w - labelW - 34) * d.value) / max);
            return (
              <View key={d.label} style={{ flexDirection: "row", alignItems: "center", marginBottom: gap }}>
                <RNText style={{ width: labelW, fontFamily: fonts.medium, fontSize: 11, color: "#475569" }} numberOfLines={1}>
                  {d.label}
                </RNText>
                <Svg width={bw + 4} height={barHeight}>
                  <Rect x={0} y={0} width={bw} height={barHeight} rx={6} fill={color} />
                </Svg>
                <RNText style={{ marginLeft: 6, fontFamily: fonts.semibold, fontSize: 11, color: "#475569" }}>{d.value}</RNText>
              </View>
            );
          })
        : null}
    </View>
  );
}

// Vertical bars with the ₹ axis. data: [{ name, value }]
export function VBarChart({ data, height = 240, format = fmt }) {
  const [w, setW] = useState(0);
  const padL = 62;
  const padR = 8;
  const padT = 10;
  const padB = 26;
  const ih = height - padT - padB;
  const iw = Math.max(0, w - padL - padR);
  const maxVal = Math.max(...data.map((d) => d.value), 0);
  const max = maxVal > 0 ? Math.ceil(maxVal * 1.1) : 1000;
  const slot = data.length ? iw / data.length : 0;
  const bw = Math.min(40, slot * 0.6);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="5%" stopColor="#6366f1" stopOpacity={1} />
              <Stop offset="95%" stopColor="#4f46e5" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const gy = padT + ih - t * ih;
            return (
              <G key={t}>
                <Line x1={padL} x2={w - padR} y1={gy} y2={gy} stroke="#F1F5F9" strokeWidth={1} strokeDasharray="3 3" />
                <SvgText x={padL - 8} y={gy + 4} fontSize={10} fontWeight="700" fill="#94a3b8" textAnchor="end">
                  {format(Math.round(max * t))}
                </SvgText>
              </G>
            );
          })}
          {data.map((d, i) => {
            const h = (d.value / max) * ih;
            const cx = padL + slot * i + slot / 2;
            return (
              <G key={`${d.name}-${i}`}>
                <Rect x={cx - bw / 2} y={padT + ih - h} width={bw} height={Math.max(0, h)} rx={6} fill="url(#barGrad)" />
                <SvgText x={cx} y={height - 8} fontSize={10} fontWeight="700" fill="#94a3b8" textAnchor="middle">
                  {d.name}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

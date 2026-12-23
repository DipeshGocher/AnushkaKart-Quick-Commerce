import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Polygon, Text as SvgText } from "react-native-svg";
import { ChevronDown, ChevronUp, Scale } from "lucide-react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { GROCERY_PACKING_PRESETS, PACKING_PRESETS, PHONE_PACKING_PRESETS, cmToInch, composeWeight, fmtKg, inchToCm, matchPreset, parcelAdvice, parcelSummary, parseWeightInput } from "../utils/parcel";

const SIDES = [
  ["length", "Length"],
  ["breadth", "Width"],
  ["height", "Height"],
];

// A simple box with its three sides named, so nobody has to guess which side is which.
function BoxDiagram() {
  return (
    <Svg viewBox="-24 0 224 130" width={192} height={112}>
      <Polygon points="30,50 120,50 120,110 30,110" fill="#f8fafc" stroke="#475569" strokeWidth="2" />
      <Polygon points="30,50 60,25 150,25 120,50" fill="#e2e8f0" stroke="#475569" strokeWidth="2" />
      <Polygon points="120,50 150,25 150,85 120,110" fill="#cbd5e1" stroke="#475569" strokeWidth="2" />
      <SvgText x="75" y="126" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f766e">Length</SvgText>
      <SvgText x="172" y="62" textAnchor="middle" fontSize="11" fontWeight="700" fill="#b45309">Width</SvgText>
      <SvgText x="14" y="84" textAnchor="middle" fontSize="11" fontWeight="700" fill="#4338ca">Height</SvgText>
    </Svg>
  );
}

const UNITS = [
  { value: "g", label: "g" },
  { value: "kg", label: "kg" },
];

/**
 * Parcel weight (number + g/kg) and box size (port of shared/components/ParcelSizeFields.jsx). All four are required.
 *   - ready packing sizes fill the three sides in one tap
 *   - the sides can be typed in cm or inch; formData ALWAYS keeps cm (the courier only knows cm)
 *   - a live note says how many kg the courier will count
 * formData.weight stays one text value ("500 g").
 */
export default function ParcelSizeFields({ formData, setFormData, phone = false, grocery = false }) {
  const presets = phone ? PHONE_PACKING_PRESETS : grocery ? GROCERY_PACKING_PRESETS : PACKING_PRESETS;
  const initial = parseWeightInput(formData.weight);
  const [unit, setUnit] = useState(initial.unit);
  const { value } = parseWeightInput(formData.weight);
  // a half typed number like "1." must not be thrown away
  const [typed, setTyped] = useState(value);
  const shown = value === "" && typed === "" ? "" : typed || value;

  const [sideUnit, setSideUnit] = useState("cm");
  const [sideText, setSideText] = useState({}); // what was typed (cm or inch) so "3." is not cut while typing
  const [howTo, setHowTo] = useState(false);

  const setWeight = (v, u) => {
    setTyped(v);
    setFormData((prev) => ({ ...prev, weight: composeWeight(v, u) }));
  };
  const setCm = (key, v) => setFormData((prev) => ({ ...prev, [key]: v === "" || Number.isNaN(Number(v)) ? "" : Math.max(0, Number(v)) }));
  const setSide = (key, v) => {
    const t = String(v).replace(/[^0-9.]/g, "");
    setSideText((prev) => ({ ...prev, [key]: t }));
    if (sideUnit === "inch") setCm(key, t === "" ? "" : inchToCm(t));
    else setCm(key, t);
  };
  const pickPreset = (p) => {
    setSideText({});
    setFormData((prev) => ({ ...prev, length: p.length, breadth: p.breadth, height: p.height }));
  };

  // what the box shows: the typed text while it still means the saved cm, else the saved cm (in cm or inch)
  const sideShown = (key) => {
    const cm = formData[key];
    if (cm === "" || cm == null) return "";
    const text = sideText[key];
    const asCm = sideUnit === "inch" ? inchToCm(text) : Number(text);
    if (text !== undefined && asCm === Number(cm)) return text;
    return String(sideUnit === "inch" ? cmToInch(cm) : cm);
  };

  const chosen = matchPreset(formData, presets);
  const filled = ["length", "breadth", "height"].some((k) => formData[k] !== "" && formData[k] != null);
  const summary = parcelSummary(formData);
  const advice = parcelAdvice(formData);
  const inInch = sideUnit === "inch";
  const presetOptions = [{ value: "", label: filled ? "Your own size" : "Select your packing" }, ...presets.map((p) => ({ value: p.id, label: `${p.label} (${p.example})` }))];

  return (
    <View style={s.box}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Scale size={16} color={colors.primary} />
        <Text style={s.title}>
          Parcel weight and size <Text style={{ color: colors.rose500 }}>*</Text>
        </Text>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={s.label}>Pick your packing</Text>
        <SelectField
          value={chosen?.id || ""}
          options={presetOptions}
          onChange={(id) => {
            const p = presets.find((x) => x.id === id);
            if (p) pickPreset(p);
          }}
          placeholder="Select your packing"
          label="Pick your packing"
        />
      </View>

      <View style={{ gap: 6 }}>
        <Text style={s.label}>Weight with packing *</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextField style={{ flex: 1 }} keyboardType="decimal-pad" value={shown} onChangeText={(t) => setWeight(t.replace(/[^0-9.]/g, ""), unit)} placeholder={unit === "kg" ? "e.g. 1.5" : "e.g. 500"} />
          <SelectField
            style={{ width: 96 }}
            value={unit}
            options={UNITS}
            onChange={(u) => {
              setUnit(u);
              setWeight(typed || value, u);
            }}
            label="Unit"
          />
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {SIDES.map(([key, label]) => (
          <View key={key} style={{ flex: 1, gap: 6 }}>
            <Text style={s.label} numberOfLines={1}>{label} - {inInch ? "inch" : "cm"} *</Text>
            <TextField keyboardType="decimal-pad" value={sideShown(key)} onChangeText={(t) => setSide(key, t)} placeholder={inInch ? "e.g. 8" : "e.g. 20"} inputStyle={{ paddingHorizontal: 10 }} />
            {inInch && formData[key] !== "" && formData[key] != null ? <Text style={s.cmNote}>= {formData[key]} cm</Text> : null}
          </View>
        ))}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={s.label}>Write size in</Text>
        {["cm", "inch"].map((u) => (
          <Pressable
            key={u}
            onPress={() => {
              setSideUnit(u);
              setSideText({});
            }}
            accessibilityState={{ selected: sideUnit === u }}
            style={[s.unitBtn, sideUnit === u && { borderColor: colors.primary, backgroundColor: colors.primary }]}
          >
            <Text style={[s.unitText, sideUnit === u && { color: colors.white }]}>{u}</Text>
          </Pressable>
        ))}
      </View>

      {summary ? (
        <View style={s.preview}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: "#064E3B" }}>
            Courier will count: <Text style={{ fontFamily: fonts.bold }}>{fmtKg(summary.billableKg)} kg</Text>
            {summary.volumetricHeavier ? <Text style={{ fontFamily: fonts.medium }}> (the box is big, so the box weight is used)</Text> : null}
          </Text>
          <Text style={{ fontFamily: fonts.medium, fontSize: 11, color: "#047857" }}>
            Real weight {fmtKg(summary.actualKg)} kg · Box weight {fmtKg(summary.volumetricKg)} kg
          </Text>
        </View>
      ) : (
        <Text style={s.previewEmpty}>Fill the weight and size. The courier weight will show here.</Text>
      )}

      {advice.map((a, i) => (
        <Text key={i} style={[s.advice, a.level === "warn" ? { borderColor: "#FCD34D", backgroundColor: "#FFFBEB", color: "#78350F" } : { borderColor: "#BAE6FD", backgroundColor: "#F0F9FF", color: "#0C4A6E" }]}>
          {a.level === "warn" ? "⚠ " : "💡 "}
          {a.text}
        </Text>
      ))}

      <View style={s.howto}>
        <Pressable onPress={() => setHowTo((o) => !o)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 }}>How to measure?</Text>
          {howTo ? <ChevronUp size={16} color={colors.slate500} /> : <ChevronDown size={16} color={colors.slate500} />}
        </Pressable>
        {howTo ? (
          <View style={{ gap: 12, marginTop: 12, alignItems: "center" }}>
            <BoxDiagram />
            <View style={{ gap: 4, alignSelf: "stretch" }}>
              <Text style={s.step}>1. Weigh the product inside the packing you will give to the courier.</Text>
              <Text style={s.step}>2. Measure the packing with a tape: the longest side is the length, the other flat side is the width, and how tall it stands is the height.</Text>
              <Text style={s.step}>3. If the size is less than the real one, the courier will charge extra from your payout.</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: "rgba(248,250,252,0.9)", padding: 16, borderRadius: radius.xl, borderWidth: 1, borderColor: "rgba(226,232,240,0.9)", gap: 14 },
  title: { fontFamily: fonts.extrabold, fontSize: 14, color: colors.slate800 },
  label: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 0.8 },
  cmNote: { fontFamily: fonts.semibold, fontSize: 10, color: colors.slate500 },
  unitBtn: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 4 },
  unitText: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  preview: { borderRadius: radius.lg, borderWidth: 1, borderColor: "#A7F3D0", backgroundColor: "rgba(236,253,245,0.7)", paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  previewEmpty: { borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: colors.slate300, paddingHorizontal: 16, paddingVertical: 10, fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  advice: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontFamily: fonts.semibold, fontSize: 11, lineHeight: 16, overflow: "hidden" },
  howto: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, paddingHorizontal: 16, paddingVertical: 10 },
  step: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate600, lineHeight: 16 },
});

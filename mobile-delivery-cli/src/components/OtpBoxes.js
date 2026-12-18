import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import TextInput from "./TextInput";
import { colors, fonts } from "../theme";

// Four (or `length`) one-digit boxes: typing moves on, Backspace moves back, a pasted code fills all boxes.
// `value` is an array of single characters.
export default function OtpBoxes({ value, onChange, length = 4, autoFocus = false, disabled = false, error = false }) {
  const refs = useRef([]);
  const set = (index, digit) => {
    const next = [...value];
    next[index] = digit;
    onChange(next);
  };
  const onText = (index, text) => {
    const digits = String(text || "").replace(/\D/g, "");
    if (!digits) {
      set(index, "");
      return;
    }
    if (digits.length > 1) {
      // a whole code was pasted or auto-filled
      const next = Array.from({ length }, (_, i) => digits[i] || "");
      onChange(next);
      refs.current[Math.min(digits.length, length) - 1]?.focus();
      return;
    }
    set(index, digits);
    if (index < length - 1) refs.current[index + 1]?.focus();
  };
  return (
    <View style={s.row}>
      {Array.from({ length }, (_, i) => (
        <TextInput
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={value[i] || ""}
          onChangeText={(t) => onText(i, t)}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === "Backspace" && !value[i] && i > 0) refs.current[i - 1]?.focus();
          }}
          keyboardType="number-pad"
          maxLength={length}
          editable={!disabled}
          autoFocus={autoFocus && i === 0}
          selectTextOnFocus
          textContentType={i === 0 ? "oneTimeCode" : "none"}
          autoComplete={i === 0 ? "sms-otp" : "off"}
          style={[s.box, value[i] ? s.filled : null, error ? s.bad : null, disabled ? { opacity: 0.5 } : null]}
          accessibilityLabel={`Digit ${i + 1}`}
        />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", gap: 12 },
  box: { width: 56, height: 56, textAlign: "center", fontFamily: fonts.black, fontSize: 24, color: colors.slate900, borderWidth: 2, borderColor: colors.slate100, borderRadius: 16, backgroundColor: colors.slate50 },
  bad: { borderColor: "#FCA5A5", backgroundColor: "#FEF2F2" },
  filled: { borderColor: colors.brand200, backgroundColor: colors.white },
});

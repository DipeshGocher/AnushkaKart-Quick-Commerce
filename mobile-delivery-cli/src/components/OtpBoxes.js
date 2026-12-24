import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import TextInput from "./TextInput";
import { colors, fonts } from "../theme";

// Four (or `length`) one-digit boxes: typing moves on, Backspace moves back, a pasted code fills all boxes.
// `value` is an array of single characters.
// The digit is drawn by a plain Text exactly in the middle of the box (a TextInput of a fixed height shows a big font
// shifted up and cut on Android); the TextInput lies on top of it, invisible, and only takes the typing.
export default function OtpBoxes({ value, onChange, length = 4, autoFocus = false, disabled = false, error = false }) {
  const refs = useRef([]);
  const [focused, setFocused] = useState(-1);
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
        <View key={i} style={[s.box, value[i] ? s.filled : null, focused === i ? s.focus : null, error ? s.bad : null, disabled ? { opacity: 0.5 } : null]}>
          <Text style={s.digit} allowFontScaling={false}>
            {value[i] || ""}
          </Text>
          <TextInput
            ref={(el) => (refs.current[i] = el)}
            value={value[i] || ""}
            onChangeText={(t) => onText(i, t)}
            onFocus={() => setFocused(i)}
            onBlur={() => setFocused((cur) => (cur === i ? -1 : cur))}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === "Backspace" && !value[i] && i > 0) refs.current[i - 1]?.focus();
            }}
            keyboardType="number-pad"
            maxLength={length}
            editable={!disabled}
            autoFocus={autoFocus && i === 0}
            selectTextOnFocus
            caretHidden
            underlineColorAndroid="transparent"
            textContentType={i === 0 ? "oneTimeCode" : "none"}
            autoComplete={i === 0 ? "sms-otp" : "off"}
            style={s.hidden}
            accessibilityLabel={`Digit ${i + 1}`}
          />
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", gap: 12 },
  box: { width: 56, height: 56, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.slate100, borderRadius: 16, backgroundColor: colors.slate50, overflow: "hidden" },
  digit: { fontFamily: fonts.black, fontSize: 24, lineHeight: 32, color: colors.slate900, textAlign: "center", textAlignVertical: "center", includeFontPadding: false },
  hidden: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, padding: 0, color: "transparent", fontSize: 24, textAlign: "center" },
  focus: { borderColor: colors.brand500 || colors.brand200, backgroundColor: colors.white },
  bad: { borderColor: "#FCA5A5", backgroundColor: "#FEF2F2" },
  filled: { borderColor: colors.brand200, backgroundColor: colors.white },
});

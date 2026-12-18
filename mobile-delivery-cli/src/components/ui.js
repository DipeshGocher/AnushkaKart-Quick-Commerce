import { useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View, KeyboardAvoidingView, Platform } from "react-native";
import TextInput from "./TextInput";
import LinearGradient from "react-native-linear-gradient";
import { AlertCircle, CheckCircle, ChevronDown, Eye, EyeOff, X, Check } from "lucide-react-native";
import { colors, fonts, radius } from "../theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SlideModal from "./SlideModal";

// Small shared building blocks of the delivery panel (the web app uses the same look through Tailwind classes).

export function FieldError({ message }) {
  if (!message) return null;
  return (
    <View style={s.errRow} accessibilityRole="alert">
      <AlertCircle size={13} color={colors.rose500} />
      <Text style={s.errText}>{message}</Text>
    </View>
  );
}

export function FieldOk({ message }) {
  if (!message) return null;
  return (
    <View style={s.errRow}>
      <CheckCircle size={13} color={colors.emerald600} />
      <Text style={[s.errText, { color: colors.emerald600 }]}>{message}</Text>
    </View>
  );
}

// Text box: grey fill, 2px border, optional left icon, optional password eye. `state` = "ok" | "bad" | undefined
export function TextField({ icon: Icon, secure, state, error, style, inputStyle, multiline, right, ...props }) {
  const [show, setShow] = useState(false);
  const [focus, setFocus] = useState(false);
  const bad = !!error || state === "bad";
  const border = bad ? "#FB7185" : state === "ok" ? colors.emerald500 : focus ? colors.primary : colors.slate200;
  return (
    <View style={style}>
      <View style={[s.field, multiline && s.fieldMulti, { borderColor: border, backgroundColor: focus ? colors.white : colors.slate50 }]}>
        {Icon ? (
          <View style={[s.fieldIcon, multiline && { top: 16 }]}>
            <Icon size={18} color={colors.slate400} />
          </View>
        ) : null}
        <TextInput
          {...props}
          multiline={multiline}
          secureTextEntry={secure && !show}
          placeholderTextColor={colors.slate400}
          onFocus={(e) => {
            setFocus(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            props.onBlur?.(e);
          }}
          style={[s.input, Icon && { paddingLeft: 44 }, (secure || right) && { paddingRight: 48 }, multiline && { minHeight: 76, textAlignVertical: "top", paddingTop: 14 }, inputStyle]}
        />
        {secure ? (
          <Pressable style={s.eye} onPress={() => setShow((v) => !v)} hitSlop={8} accessibilityLabel={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff size={18} color={colors.slate400} /> : <Eye size={18} color={colors.slate400} />}
          </Pressable>
        ) : right ? (
          <View style={s.eye}>{right}</View>
        ) : null}
      </View>
      <FieldError message={error} />
    </View>
  );
}

export function Button({ title, onPress, loading, disabled, variant = "primary", icon: Icon, style, small }) {
  const off = disabled || loading;
  const v = BUTTONS[variant] || BUTTONS.primary;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: v.bg, borderColor: v.border }, off && { opacity: 0.5 }, pressed && !off && { opacity: 0.85 }, style]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
    >
      {loading ? <ActivityIndicator size="small" color={v.fg} /> : Icon ? <Icon size={small ? 15 : 17} color={v.fg} /> : null}
      <Text style={[s.btnText, small && { fontSize: 12 }, { color: v.fg }]}>{title}</Text>
    </Pressable>
  );
}

const BUTTONS = {
  primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
  dark: { bg: colors.slate900, fg: colors.white, border: colors.slate900 },
  soft: { bg: colors.slate100, fg: colors.slate700, border: colors.slate100 },
  outline: { bg: colors.white, fg: colors.slate700, border: colors.slate200 },
  danger: { bg: colors.rose500, fg: colors.white, border: colors.rose500 },
  dangerSoft: { bg: "#FFF1F2", fg: colors.rose600, border: "#FFE4E6" },
  success: { bg: colors.emerald600, fg: colors.white, border: colors.emerald600 },
  primarySoft: { bg: colors.brand100, fg: colors.primaryDark, border: colors.brand100 },
};

export function Card({ children, style }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Badge({ label, bg = colors.slate100, fg = colors.slate600, style }) {
  return (
    <View style={[s.badge, { backgroundColor: bg }, style]}>
      <Text style={[s.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Chip({ label, on, onPress, bad }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn, !on && bad && { borderColor: "#FDA4AF", backgroundColor: "#FFF1F2" }]} accessibilityRole="button" accessibilityState={{ selected: !!on }}>
      <Text style={[s.chipText, on && { color: colors.white }]}>{on ? "✓ " : ""}{label}</Text>
    </Pressable>
  );
}

export function Spinner({ style }) {
  return (
    <View style={[{ padding: 32, alignItems: "center" }, style]}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function EmptyState({ title, text, icon: Icon, action }) {
  return (
    <View style={s.empty}>
      {Icon ? <Icon size={40} color={colors.slate300} /> : null}
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={s.emptyText}>{text}</Text> : null}
      {action}
    </View>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <View style={s.empty}>
      <AlertCircle size={40} color={colors.rose500} />
      <Text style={s.emptyTitle}>{message || "Could not load. Please try again."}</Text>
      {onRetry ? <Button title="Try again" onPress={onRetry} small style={{ marginTop: 12 }} /> : null}
    </View>
  );
}

// A sheet that slides from the bottom (Android back button closes it).
export function Sheet({ visible, onClose, title, children, height, footer }) {
  const insets = useSafeAreaInsets();
  return (
    <SlideModal dim="rgba(15,23,42,0.45)" visible={!!visible} transparent onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, height ? { height } : { maxHeight: "88%" }, { paddingBottom: 12 + insets.bottom }]}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle} numberOfLines={1}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close" style={s.sheetClose}>
              <X size={18} color={colors.slate600} />
            </Pressable>
          </View>
          <View style={{ flexShrink: 1 }}>{children}</View>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </SlideModal>
  );
}

// A centred question box (replaces window.confirm / window.alert).
export function Dialog({ visible, title, message, onClose, actions, children }) {
  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.dialogBack} onPress={onClose}>
        <Pressable style={s.dialog} onPress={() => {}}>
          {!!title && <Text style={s.dialogTitle}>{title}</Text>}
          {!!message && <Text style={s.dialogMsg}>{message}</Text>}
          {children}
          <View style={s.dialogActions}>{actions}</View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// Replacement for <select>: shows the chosen label, opens a list.
export function SelectField({ value, options, onChange, placeholder = "Select", icon: Icon, error, disabled, label, style }) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => String(o.value) === String(value));
  return (
    <View style={style}>
      <Pressable
        onPress={() => !disabled && setOpen(true)}
        style={[s.field, s.select, { borderColor: error ? "#FB7185" : colors.slate200 }, disabled && { opacity: 0.5 }]}
        accessibilityRole="button"
      >
        {Icon ? <Icon size={18} color={colors.slate400} style={{ marginRight: 10 }} /> : null}
        <Text style={[s.selectText, !chosen && { color: colors.slate400 }]} numberOfLines={1}>{chosen ? chosen.label : placeholder}</Text>
        <ChevronDown size={18} color={colors.slate400} />
      </Pressable>
      <FieldError message={error} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label || placeholder}>
        <FlatList
          data={options}
          keyExtractor={(o) => String(o.value)}
          style={{ maxHeight: 420 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const on = String(item.value) === String(value);
            return (
              <Pressable
                style={[s.opt, on && { backgroundColor: colors.brand50 }]}
                onPress={() => {
                  setOpen(false);
                  onChange?.(item.value);
                }}
              >
                <Text style={[s.optText, on && { color: colors.primaryDark, fontFamily: fonts.semibold }]}>{item.label}</Text>
                {on ? <Check size={16} color={colors.primary} /> : null}
              </Pressable>
            );
          }}
          ListEmptyComponent={<Text style={s.emptyText}>Nothing to choose from.</Text>}
        />
      </Sheet>
    </View>
  );
}

export const Label = ({ children, required }) => (
  <Text style={s.label}>
    {children}
    {required ? <Text style={{ color: colors.rose500 }}> *</Text> : null}
  </Text>
);

const s = StyleSheet.create({
  errRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4, paddingHorizontal: 4 },
  errText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.rose500, flexShrink: 1 },
  field: { flexDirection: "row", alignItems: "center", borderWidth: 2, borderRadius: radius.md, minHeight: 52 },
  fieldMulti: { alignItems: "flex-start" },
  fieldIcon: { position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center", zIndex: 1 },
  input: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.slate700, paddingHorizontal: 16, paddingVertical: 12 },
  eye: { position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center", paddingHorizontal: 4 },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 50, borderRadius: radius.xl, paddingHorizontal: 20, borderWidth: 1 },
  btnSmall: { minHeight: 38, borderRadius: radius.lg, paddingHorizontal: 14 },
  btnText: { fontFamily: fonts.bold, fontSize: 13, letterSpacing: 0.3 },
  card: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 16, borderWidth: 1, borderColor: colors.slate100 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.4, textTransform: "uppercase" },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, borderWidth: 2, borderColor: colors.slate200, backgroundColor: colors.slate50 },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  empty: { alignItems: "center", justifyContent: "center", padding: 32, gap: 8 },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.slate700, textAlign: "center" },
  emptyText: { fontFamily: fonts.regular, fontSize: 13, color: colors.slate500, textAlign: "center" },
  backdrop: { flex: 1, backgroundColor: "transparent" },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 12 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate900, flex: 1, paddingRight: 12 },
  sheetClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  dialogBack: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", alignItems: "center", justifyContent: "center", padding: 24 },
  dialog: { width: "100%", maxWidth: 420, backgroundColor: colors.white, borderRadius: 24, padding: 20 },
  dialogTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.slate900, marginBottom: 6 },
  dialogMsg: { fontFamily: fonts.regular, fontSize: 14, color: colors.slate600, lineHeight: 20 },
  dialogActions: { flexDirection: "row", gap: 10, marginTop: 18 },
  select: { paddingHorizontal: 16, backgroundColor: colors.slate50 },
  selectText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.slate700 },
  opt: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  optText: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate700, flexShrink: 1 },
  label: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 },
});

// Badge colours of the web <Badge variant=...> (shared/components/ui/Badge.jsx)
const VARIANTS = {
  primary: { bg: "#F5F5FF", fg: "#4F4FDD", border: "#EEEEFF" },
  success: { bg: "#ECFDF5", fg: "#047857", border: "#D1FAE5" },
  warning: { bg: "#FFFBEB", fg: "#B45309", border: "#FEF3C7" },
  error: { bg: "#FFF1F2", fg: "#BE123C", border: "#FFE4E6" },
  info: { bg: "#F5F5FF", fg: "#4F4FDD", border: "#EEEEFF" },
  secondary: { bg: "#F1F5F9", fg: "#334155", border: "#E2E8F0" },
  gray: { bg: "#F9FAFB", fg: "#374151", border: "#F3F4F6" },
};
export function VariantBadge({ variant = "gray", label, style, textStyle }) {
  const v = VARIANTS[variant] || VARIANTS.gray;
  return (
    <View style={[{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, backgroundColor: v.bg, borderColor: v.border }, style]}>
      <Text style={[{ fontFamily: fonts.medium, fontSize: 10, color: v.fg }, textStyle]}>{label}</Text>
    </View>
  );
}

// Card with a diagonal colour gradient behind its content (Tailwind bg-gradient-to-br)
export function GradientBox({ colors: stops, style, children, radius: r = 16 }) {
  return (
    <LinearGradient colors={stops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: r, overflow: "hidden" }, style]}>
      {children}
    </LinearGradient>
  );
}

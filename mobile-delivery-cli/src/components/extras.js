import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import TextInput from "./TextInput";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Calendar, ChevronLeft, ChevronRight, Search, X } from "lucide-react-native";
import { colors, fonts, radius } from "../theme";

// ISO date (YYYY-MM-DD) <-> Date, in the phone's local time
const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromIso = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
};
export const todayIso = () => toIso(new Date());

// Replacement for the web <DatePicker>: a box that opens the Android date dialog.
export function DateField({ value, onChange, placeholder = "Select date", min, max, disabled, style }) {
  const open = () => {
    if (disabled) return;
    DateTimePickerAndroid.open({
      value: fromIso(value),
      mode: "date",
      maximumDate: max ? fromIso(max) : undefined,
      minimumDate: min ? fromIso(min) : undefined,
      onChange: (event, date) => {
        if (event.type === "set" && date) onChange(toIso(date));
      },
    });
  };
  return (
    <Pressable onPress={open} style={[s.date, disabled && { opacity: 0.5 }, style]} accessibilityRole="button">
      <Calendar size={14} color={colors.slate500} />
      <Text style={[s.dateText, !value && { color: colors.slate400 }]} numberOfLines={1}>{value ? value.split("-").reverse().join("/") : placeholder}</Text>
    </Pressable>
  );
}

export function SearchBox({ value, onChangeText, placeholder, style }) {
  return (
    <View style={[s.search, style]}>
      <Search size={16} color={colors.slate500} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.slate500}
        style={s.searchInput}
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={8} accessibilityLabel="Clear search">
          <X size={16} color={colors.slate500} />
        </Pressable>
      ) : null}
    </View>
  );
}

// Horizontal tab strip with an underline on the active tab (web: the tab row above a table)
export function Tabs({ tabs, active, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8 }} style={s.tabs}>
      {tabs.map((t) => {
        const label = typeof t === "string" ? t : t.label;
        const value = typeof t === "string" ? t : t.value;
        const on = active === value;
        return (
          <Pressable key={value} onPress={() => onChange(value)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[s.tabText, on && { color: colors.primary }]}>{label}</Text>
            {on ? <View style={s.tabLine} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Pagination({ page, totalPages, total, onPageChange, loading }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <View style={s.pag}>
      <Pressable disabled={loading || page <= 1} onPress={() => onPageChange(page - 1)} style={[s.pagBtn, (loading || page <= 1) && { opacity: 0.4 }]} accessibilityLabel="Previous page">
        <ChevronLeft size={18} color={colors.slate700} />
      </Pressable>
      <Text style={s.pagText}>
        Page {page} of {totalPages}
        {total ? `  •  ${total} total` : ""}
      </Text>
      <Pressable disabled={loading || page >= totalPages} onPress={() => onPageChange(page + 1)} style={[s.pagBtn, (loading || page >= totalPages) && { opacity: 0.4 }]} accessibilityLabel="Next page">
        <ChevronRight size={18} color={colors.slate700} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  date: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(241,245,249,0.7)", borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", borderRadius: radius.md, paddingHorizontal: 10, minHeight: 40 },
  dateText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.slate700 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(241,245,249,0.5)", borderRadius: radius.md, paddingHorizontal: 14, minHeight: 44 },
  searchInput: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.slate700, paddingVertical: 8 },
  tabs: { borderBottomWidth: 1, borderBottomColor: colors.slate100, backgroundColor: "rgba(248,250,252,0.3)", flexGrow: 0 },
  tab: { paddingVertical: 14, paddingHorizontal: 10 },
  tabText: { fontFamily: fonts.bold, fontSize: 13, color: colors.slate600 },
  tabLine: { position: "absolute", bottom: 0, left: 8, right: 8, height: 2, borderRadius: 1, backgroundColor: colors.primary },
  pag: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },
  pagBtn: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate200, alignItems: "center", justifyContent: "center" },
  pagText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 },
});

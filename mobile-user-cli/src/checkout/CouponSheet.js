import { View, Text, Pressable, ScrollView, Modal, StyleSheet, KeyboardAvoidingView, Platform } from "react-native";
import TextInput from "../components/TextInput";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tag, Check, Search } from "lucide-react-native";
import { fonts } from "../theme";
import SlideModal from "../components/SlideModal";

// Port of checkout/components/CheckoutCouponSection.jsx (the "Apply Coupon" dialog becomes a bottom sheet).
export default function CouponSheet({ coupons, selectedCoupon, manualCode, onApplyCoupon, onManualCodeChange, isOpen, onOpenChange, onApplyManualCode }) {
  const insets = useSafeAreaInsets();
  return (
    <SlideModal dim="rgba(0,0,0,0.5)" visible={isOpen} transparent onRequestClose={() => onOpenChange(false)} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={() => onOpenChange(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]} onPress={() => {}}>
            <Text style={styles.title}>Apply Coupon</Text>
            <Text style={styles.desc}>Browse available offers and save more.</Text>
            <ScrollView style={{ maxHeight: 360, marginTop: 12 }} contentContainerStyle={{ gap: 16, paddingVertical: 4 }} keyboardShouldPersistTaps="handled">
              {!coupons || coupons.length === 0 ? (
                <Text style={styles.none}>No coupons available right now.</Text>
              ) : (
                coupons.map((coupon) => {
                  const applied = selectedCoupon?.code === coupon.code;
                  return (
                    <View key={coupon.code} style={[styles.card, applied ? styles.cardOn : styles.cardOff]}>
                      {applied && (
                        <View style={styles.tick}>
                          <Check size={12} color="#FFFFFF" strokeWidth={4} />
                        </View>
                      )}
                      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
                        <View style={[styles.iconBox, applied && { backgroundColor: "rgba(102,102,255,0.1)" }]}>
                          <Tag size={20} color="#6666FF" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.code}>{coupon.code}</Text>
                          <Text style={styles.cdesc}>{coupon.description}</Text>
                          <Pressable onPress={() => onApplyCoupon(coupon)} disabled={applied} style={[styles.applyBtn, applied ? styles.applyOn : styles.applyOff]}>
                            <Text style={[styles.applyText, { color: applied ? "#6666FF" : "#FFFFFF" }]}>{applied ? "Applied" : "Apply Now"}</Text>
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
            <View style={styles.manual}>
              <Search size={16} color="#94A3B8" style={{ position: "absolute", left: 12 }} />
              <TextInput
                value={manualCode}
                onChangeText={(v) => onManualCodeChange(v.toUpperCase())}
                placeholder="Enter coupon code manually"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                autoCorrect={false}
                style={styles.input}
              />
              <Pressable onPress={() => onApplyManualCode(manualCode)} style={{ position: "absolute", right: 12 }} hitSlop={8}>
                <Text style={styles.check}>CHECK</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </SlideModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  title: { fontSize: 18, fontFamily: fonts.semibold, color: "#0F172A" },
  desc: { fontSize: 14, fontFamily: fonts.regular, color: "#64748B", marginTop: 2 },
  none: { fontSize: 12, fontFamily: fonts.medium, color: "#94A3B8", textAlign: "center", paddingVertical: 16 },
  card: { padding: 16, borderRadius: 16, borderWidth: 2, overflow: "hidden" },
  cardOn: { borderColor: "#6666FF", backgroundColor: "#F5F5FF" },
  cardOff: { borderColor: "#F1F5F9", backgroundColor: "#FFFFFF" },
  tick: { position: "absolute", top: 0, right: 0, padding: 6, backgroundColor: "#6666FF", borderBottomLeftRadius: 12 },
  iconBox: { padding: 12, borderRadius: 16, backgroundColor: "#F5F5FF" },
  code: { fontSize: 16, fontFamily: fonts.black, color: "#1E293B", letterSpacing: 1, marginBottom: 4 },
  cdesc: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B", lineHeight: 19, marginBottom: 12 },
  applyBtn: { paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  applyOn: { backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: "#6666FF" },
  applyOff: { backgroundColor: "#6666FF" },
  applyText: { fontSize: 14, fontFamily: fonts.bold },
  manual: { marginTop: 12, justifyContent: "center" },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", paddingLeft: 40, paddingRight: 64, fontSize: 14, fontFamily: fonts.regular, color: "#0F172A" },
  check: { fontSize: 12, fontFamily: fonts.bold, color: "#6666FF" },
});

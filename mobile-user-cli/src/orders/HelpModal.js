import { View, Text, Pressable, Modal, Linking, StyleSheet } from "react-native";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X, MessageCircle, Phone, ChevronRight, AlertCircle, PackageX, Truck, PlusCircle } from "lucide-react-native";
import { useSettings } from "../settings/SettingsContext";
import { colors, fonts } from "../theme";
import SlideModal from "../components/SlideModal";

// Port of customer/components/order/HelpModal.jsx (bottom sheet)
const issues = [
  { icon: PackageX, label: "Items missing or incorrect", sub: "Get a refund or replacement" },
  { icon: AlertCircle, label: "Item quality issue", sub: "Report damaged or expired items" },
  { icon: Truck, label: "Delivery delay", sub: "Track your order status" },
];

export default function HelpModal({ isOpen, onClose }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const phone = String(settings?.supportPhone || settings?.phone || "").replace(/[^\d+]/g, "");
  const go = (path) => {
    onClose();
    router.push(path);
  };
  const call = () => {
    if (phone) Linking.openURL(`tel:${phone}`).catch(() => {});
  };

  return (
    <SlideModal dim="rgba(0,0,0,0.6)" visible={Boolean(isOpen)} transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
            <View>
              <Text style={styles.title}>Need Help?</Text>
              <Text style={styles.sub}>Select an issue with your order</Text>
            </View>
            <Pressable onPress={onClose} style={styles.close} accessibilityLabel="Close">
              <X size={20} color={colors.slate500} />
            </Pressable>
          </View>

          <View style={{ gap: 12, marginBottom: 32 }}>
            {issues.map((item) => (
              <Pressable key={item.label} style={styles.issue}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 16, flex: 1 }}>
                  <View style={styles.issueIcon}>
                    <item.icon size={20} color={colors.slate500} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.issueLabel}>{item.label}</Text>
                    <Text style={styles.issueSub}>{item.sub}</Text>
                  </View>
                </View>
                <ChevronRight size={18} color={colors.slate300} />
              </Pressable>
            ))}
          </View>

          <Pressable onPress={() => go("/support")} style={styles.ticket}>
            <PlusCircle size={18} color={colors.primary} />
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.primary }}>Raise a Ticket</Text>
          </Pressable>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
            <Pressable onPress={() => go("/chat")} style={[styles.half, { backgroundColor: colors.slate900 }]}>
              <MessageCircle size={18} color="#fff" />
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#fff" }}>Chat Us</Text>
            </Pressable>
            <Pressable onPress={call} style={[styles.half, { borderWidth: 1, borderColor: colors.slate200 }]}>
              <Phone size={18} color={colors.slate700} />
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate700 }}>Call Us</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </SlideModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 24 },
  title: { fontFamily: fonts.black, fontSize: 20, color: colors.slate800 },
  sub: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500 },
  close: { padding: 8, backgroundColor: colors.slate50, borderRadius: 999 },
  issue: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  issueIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center" },
  issueLabel: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 },
  issueSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate400 },
  ticket: { paddingVertical: 14, borderRadius: 12, borderWidth: 2, borderColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  half: { flex: 1, paddingVertical: 14, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});

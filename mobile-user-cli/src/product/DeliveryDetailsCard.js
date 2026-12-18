import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BadgeCheck, ChevronDown, ChevronRight, ChevronUp, Home, MapPin, RotateCcw, Store } from "lucide-react-native";
import { useRouter } from "../navigation/router";
import { useLocation } from "../location/LocationContext";
import { customerReturnLabel } from "../utils/platformRules";
import { fonts } from "../theme";

// "Delivery details" box on the product page (same look as the Flipkart one): it opens by itself and holds three rows
//   1. the delivery address (tap to change it)
//   2. "Sold by <shop>" (tap to see all products of that shop)
//   3. the return rule for THIS product + "Anushka Connect Assured"
// The return days come from the admin (Return Modes: Local delivery / Shiprocket); Yes/No comes from the seller's product form.
export default function DeliveryDetailsCard({ product, settings, isShiprocket, shopName, onOpenStore }) {
  const router = useRouter();
  const { currentLocation } = useLocation();
  const [open, setOpen] = useState(true);

  const returnable = product?.isReturnable !== false;
  const days = customerReturnLabel(settings, isShiprocket);
  const note = String(product?.returnPolicyNote || "").trim();
  const label = String(currentLocation?.type || currentLocation?.label || "HOME").toUpperCase();
  const address = currentLocation?.address || currentLocation?.name || currentLocation?.city || "";

  return (
    <View>
      <Pressable onPress={() => setOpen((v) => !v)} style={s.head} accessibilityRole="button" accessibilityLabel="Delivery details">
        <Text style={s.title}>Delivery details</Text>
        <View style={s.chev}>{open ? <ChevronUp size={18} color="#475569" /> : <ChevronDown size={18} color="#475569" />}</View>
      </Pressable>

      {open ? (
        <View style={s.box}>
          <Pressable onPress={() => router.push("/location")} style={s.row} accessibilityRole="button" accessibilityLabel="Change delivery address">
            {address ? <Home size={20} color="#334155" /> : <MapPin size={20} color="#334155" />}
            <Text style={s.rowText} numberOfLines={1}>
              {address ? (
                <>
                  <Text style={s.bold}>{label}</Text>
                  {`  ${address}`}
                </>
              ) : (
                "Select delivery address"
              )}
            </Text>
            <ChevronRight size={18} color="#64748B" />
          </Pressable>

          {shopName ? (
            <>
              <View style={s.line} />
              <Pressable onPress={onOpenStore} style={s.row} accessibilityRole="button" accessibilityLabel={`Sold by ${shopName}`}>
                <Store size={20} color="#334155" />
                <Text style={s.rowText} numberOfLines={1}>
                  {"Sold by "}
                  <Text style={s.bold}>{shopName}</Text>
                </Text>
                <ChevronRight size={18} color="#64748B" />
              </Pressable>
            </>
          ) : null}

          <View style={s.line} />
          <View style={s.row}>
            <RotateCcw size={20} color={returnable ? "#15803D" : "#B91C1C"} />
            <View style={{ flex: 1 }}>
              <Text style={[s.returnTitle, { color: returnable ? "#0F172A" : "#B91C1C" }]}>{returnable ? "Return available" : "No return available"}</Text>
              {returnable ? <Text style={s.returnSub}>{`${days} return`}</Text> : note ? <Text style={s.returnSub} numberOfLines={2}>{note}</Text> : null}
            </View>
            <View style={s.assured}>
              <BadgeCheck size={18} color="#2874F0" />
              <Text style={s.assuredText}>{"Anushka Connect\nAssured"}</Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 },
  title: { fontSize: 18, fontFamily: fonts.bold, color: "#0F172A" },
  chev: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  box: { marginTop: 8, borderRadius: 14, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#FFFFFF", overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  rowText: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: "#1E293B" },
  bold: { fontFamily: fonts.bold, color: "#0F172A" },
  line: { height: 1, backgroundColor: "#E2E8F0" },
  returnTitle: { fontSize: 14, fontFamily: fonts.bold },
  returnSub: { marginTop: 2, fontSize: 12, fontFamily: fonts.regular, color: "#475569" },
  assured: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 10, borderWidth: 1, borderColor: "#BFDBFE", backgroundColor: "#EFF6FF", paddingHorizontal: 8, paddingVertical: 6 },
  assuredText: { fontSize: 10, lineHeight: 12, fontFamily: fonts.extrabold, color: "#1D4ED8" },
});

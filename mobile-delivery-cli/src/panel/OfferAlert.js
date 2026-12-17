import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { BellRing, MapPin } from "lucide-react-native";
import { colors, fonts } from "../theme";
import { useDelivery } from "./DeliveryContext";

// Full-screen "New order request" / "Return pickup request" alert (web: the portal in DeliveryLayout.jsx).
// Android back never closes it: it must be accepted, rejected or time out.
export default function OfferAlert() {
  const { activeOrder, timeLeft, acceptWindowTotal, isAcceptingOrder, acceptOffer, skipOffer } = useDelivery();
  const pct = acceptWindowTotal > 0 ? Math.max(0, Math.min(100, (timeLeft / acceptWindowTotal) * 100)) : 0;
  const o = activeOrder;
  return (
    <Modal visible={!!o} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={s.back}>
        {o ? (
          <View style={s.box}>
            <View style={s.bell}>
              <BellRing size={32} color={colors.primary} />
            </View>
            <Text style={s.title}>{o.isReturnPickup ? "Return pickup request" : "New order request"}</Text>
            <Text style={s.sub}>{o.isReturnPickup ? "Collect return item" : "Accept or reject"}</Text>
            <View style={s.earnRow}>
              <Text style={s.earn}>₹{o.earnings}</Text>
              <Text style={s.earnLabel}>Earnings</Text>
            </View>

            {o.isReturnPickup && o.items?.length > 0 ? (
              <View style={s.items}>
                <Text style={s.itemsTitle}>Return Items ({o.items.length})</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {o.items.map((item, idx) => (
                    <View key={idx} style={s.item}>
                      <View style={s.itemImg}>{item.image ? <Image source={{ uri: item.image }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Text style={s.noImg}>NO IMG</Text>}</View>
                      <View style={{ flexShrink: 1 }}>
                        <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
                        <Text style={s.itemQty}>
                          {item.quantity} Unit{item.quantity > 1 ? "s" : ""}
                        </Text>
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={{ width: "100%", gap: 14, marginBottom: 20 }}>
              <View style={s.row}>
                <View style={s.dotOuter}>
                  <View style={s.dotInner} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cap}>{o.isReturnPickup ? "Customer Pickup" : "Pickup"}</Text>
                  <Text style={s.val}>{o.pickup}</Text>
                </View>
              </View>
              <View style={s.row}>
                <MapPin size={20} color={colors.rose500} />
                <View style={{ flex: 1 }}>
                  <Text style={s.cap}>{o.isReturnPickup ? "Return To Seller" : "Drop"}</Text>
                  <Text style={s.val} numberOfLines={2}>{o.drop}</Text>
                </View>
              </View>
            </View>

            <View style={s.bar}>
              <View style={[s.barFill, { width: `${pct}%`, backgroundColor: timeLeft < 10 ? colors.rose500 : colors.primary }]} />
            </View>
            <Text style={s.left}>{timeLeft}s left to respond</Text>

            <View style={s.btns}>
              <Pressable onPress={skipOffer} disabled={isAcceptingOrder} style={[s.btn, { backgroundColor: colors.slate100 }, isAcceptingOrder && { opacity: 0.5 }]}>
                <Text style={[s.btnText, { color: colors.slate700 }]}>Reject</Text>
              </Pressable>
              <Pressable onPress={acceptOffer} disabled={isAcceptingOrder} style={[s.btn, { backgroundColor: colors.primary }, isAcceptingOrder && { opacity: 0.6 }]}>
                <Text style={[s.btnText, { color: colors.white }]}>{isAcceptingOrder ? "Accepting…" : "Accept"}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: "rgba(15,23,42,0.85)", alignItems: "center", justifyContent: "center", padding: 16 },
  box: { width: "100%", maxWidth: 340, backgroundColor: colors.white, borderRadius: 32, padding: 24, alignItems: "center", borderWidth: 4, borderColor: "rgba(102,102,255,0.2)" },
  bell: { width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(102,102,255,0.1)", alignItems: "center", justifyContent: "center", marginBottom: 16 },
  title: { fontFamily: fonts.black, fontSize: 20, color: colors.slate900, marginBottom: 4, textAlign: "center" },
  sub: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate500, textTransform: "uppercase", letterSpacing: 1, marginBottom: 16 },
  earnRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 24 },
  earn: { fontFamily: fonts.black, fontSize: 24, color: colors.brand600 },
  earnLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1 },
  items: { width: "100%", backgroundColor: colors.slate50, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100, gap: 8, marginBottom: 16 },
  itemsTitle: { fontFamily: fonts.black, fontSize: 9, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1.5, paddingHorizontal: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.white, padding: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.slate100, minWidth: 140 },
  itemImg: { width: 40, height: 40, borderRadius: 8, backgroundColor: colors.slate100, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  noImg: { fontFamily: fonts.bold, fontSize: 8, color: colors.slate300 },
  itemName: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate900, maxWidth: 90 },
  itemQty: { fontFamily: fonts.black, fontSize: 10, color: colors.primary },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  dotOuter: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.brand100, alignItems: "center", justifyContent: "center", marginTop: 4 },
  dotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#000" },
  cap: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, textTransform: "uppercase" },
  val: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  bar: { width: "100%", height: 6, borderRadius: 3, backgroundColor: colors.slate100, overflow: "hidden", marginBottom: 8 },
  barFill: { height: "100%", borderRadius: 3 },
  left: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, marginBottom: 16, textAlign: "center", width: "100%" },
  btns: { flexDirection: "row", gap: 16, width: "100%" },
  btn: { flex: 1, paddingVertical: 16, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: fonts.black, fontSize: 12, textTransform: "uppercase", letterSpacing: 1 },
});

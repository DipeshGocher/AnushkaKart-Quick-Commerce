import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { AlertTriangle, CheckCircle, ChevronDown, MessageSquare, Navigation, Package, Phone } from "lucide-react-native";
import { Button, Card } from "../components/ui";
import { PUBLIC_STATUS_STEPS } from "./orderLogic";
import { colors, fonts } from "../theme";

const call = (n) => n && Linking.openURL(`tel:${n}`).catch(() => {});
const sms = (n) => n && Linking.openURL(`sms:${n}`).catch(() => {});

const fmtDate = (d) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function SmallIconButton({ icon: Icon, onPress, label }) {
  return (
    <Pressable onPress={onPress} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={label}>
      <Icon size={18} color={colors.slate700} />
    </Pressable>
  );
}

// "New Return Task" dark card with the accept button (a return nobody has accepted yet)
export function ReturnAcceptCard({ order, distanceText, accepting, onAccept }) {
  const items = order.returnItems || order.items || [];
  return (
    <View style={s.accept}>
      <View style={s.acceptIcon}><Package size={32} color="#fff" /></View>
      <Text style={s.acceptTitle}>NEW RETURN TASK</Text>
      <Text style={s.acceptSub}>Pick up product from customer and deliver back to the seller.</Text>
      <View style={s.accTwo}>
        <View style={s.accBox}>
          <Text style={s.accBoxLabel}>EARNINGS</Text>
          <Text style={s.accBoxValue}>₹{order.returnDeliveryCommission || 0}</Text>
        </View>
        <View style={s.accBox}>
          <Text style={s.accBoxLabel}>DISTANCE</Text>
          <Text style={s.accBoxValue}>{distanceText}</Text>
        </View>
      </View>
      <Text style={[s.accBoxLabel, { alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 4 }]}>ITEMS TO PICK UP</Text>
      <ScrollView style={{ maxHeight: 160, width: "100%" }} nestedScrollEnabled>
        {items.map((item, i) => (
          <View key={i} style={s.accItem}>
            <View style={s.accImg}>
              <Image source={{ uri: item.image || item.product?.mainImage }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.accItemName} numberOfLines={1}>{item.name}</Text>
              <Text style={s.accItemQty}>Qty: {item.quantity}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
      {order.returnReason ? (
        <View style={s.reason}>
          <Text style={s.accBoxLabel}>REASON FOR RETURN</Text>
          <Text style={s.reasonText} numberOfLines={2}>{order.returnReason}</Text>
          {order.returnReasonDetail ? <Text style={s.reasonDetail} numberOfLines={2}>"{order.returnReasonDetail}"</Text> : null}
          {order.returnImages?.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 12 }}>
              {order.returnImages.map((img, idx) => (
                <Image key={idx} source={{ uri: img }} style={s.reasonImg} contentFit="cover" />
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}
      <Pressable onPress={onAccept} disabled={accepting} style={[s.acceptBtn, accepting && { opacity: 0.6 }]} accessibilityRole="button">
        <Text style={s.acceptBtnText}>{accepting ? "ACCEPTING..." : "ACCEPT TASK"}</Text>
      </Pressable>
    </View>
  );
}

export function TakenByOtherBanner() {
  return (
    <View style={s.taken}>
      <AlertTriangle size={20} color="#B91C1C" />
      <Text style={s.takenText}>This task has been accepted by another partner.</Text>
    </View>
  );
}

export function CancelledBanner({ order }) {
  return (
    <View style={s.cancel}>
      <View style={s.cancelIcon}><AlertTriangle size={28} color="#DC2626" /></View>
      <Text style={s.cancelTitle}>Order Cancelled</Text>
      <Text style={s.cancelText}>{order.cancellationReason || order.cancelReason || "This order was cancelled. No pickup or delivery action is required from your side."}</Text>
      {order.cancelledAt ? <Text style={s.cancelOn}>Cancelled on: {fmtDate(order.cancelledAt)}</Text> : null}
    </View>
  );
}

export function DeliveredBanner({ order, isReturn }) {
  const d = order.delivery;
  const dist = d?.routeDistanceKm ? `${d.routeDistanceKm} km` : d?.routeDistanceMeters ? `${(d.routeDistanceMeters / 1000).toFixed(1)} km` : "Route Completed";
  return (
    <View style={s.done}>
      <View style={s.doneHead}>
        <View style={s.doneIcon}><CheckCircle size={26} color="#059669" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.doneTitle}>{isReturn ? "Return Completed" : "Order Delivered"}</Text>
          <Text style={s.doneSub}>
            {order.deliveredAt || order.updatedAt ? `Delivered on ${fmtDate(order.deliveredAt || order.updatedAt)}` : "Package successfully handed over to customer."}
          </Text>
        </View>
      </View>
      <View style={s.doneRow}>
        <View style={s.doneBox}>
          <Text style={s.doneBoxLabel}>DISTANCE</Text>
          <Text style={s.doneBoxValue}>{dist}</Text>
        </View>
        <View style={s.doneBox}>
          <Text style={s.doneBoxLabel}>EARNING</Text>
          <Text style={s.doneBoxValue}>₹{order.riderEarnings ?? order.delivery?.riderEarning ?? order.returnDeliveryCommission ?? 25}</Text>
        </View>
      </View>
    </View>
  );
}

export function EtaCard({ summary }) {
  return (
    <View style={s.eta}>
      <View style={s.etaLeft}>
        <View style={s.etaIcon}><Navigation size={20} color="#C87400" /></View>
        <View>
          <Text style={s.etaLabel}>ESTIMATED TIME</Text>
          <Text style={s.etaValue}>{summary.arrivalTimeText}</Text>
        </View>
      </View>
      <View style={{ alignItems: "flex-end", gap: 8 }}>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={s.etaLabel}>ARRIVING IN</Text>
          <Text style={s.etaValue}>{summary.arrivingInText}</Text>
        </View>
        <View style={s.etaDist}><Text style={s.etaDistText}>Total distance: {summary.totalDistanceText}</Text></View>
      </View>
    </View>
  );
}

// The 1-2-3 progress dots
export function Stepper({ stage }) {
  const n = PUBLIC_STATUS_STEPS.length;
  return (
    <Card style={s.stepCard}>
      <View style={s.stepRow}>
        {PUBLIC_STATUS_STEPS.map(({ id, label }, i) => {
          const on = id <= stage;
          return (
            <View key={id} style={{ flexDirection: "row", alignItems: "center", flex: i === n - 1 ? 0 : 1 }}>
              <View style={[s.dot, { backgroundColor: on ? colors.primary : "#fff", borderColor: on ? colors.primary : "#e5e7eb", transform: [{ scale: id === stage ? 1.15 : 1 }] }]} accessibilityLabel={label}>
                {id < stage ? <CheckCircle size={16} color="#fff" /> : <Text style={[s.dotText, { color: on ? "#fff" : "#9ca3af" }]}>{id}</Text>}
              </View>
              {i < n - 1 ? <View style={[s.line, { backgroundColor: id < stage ? colors.brand500 : "#F1F5F9" }]} /> : null}
            </View>
          );
        })}
      </View>
      <View style={s.stepLabels}>
        {PUBLIC_STATUS_STEPS.map(({ id, label }) => (
          <Text key={id} style={s.stepLabel}>{label}</Text>
        ))}
      </View>
    </Card>
  );
}

export function PlaceCard({ icon: Icon, title, subtitle, tint, headBg, phone, withSms, children, badge }) {
  return (
    <Card style={s.place}>
      <View style={[s.placeHead, { backgroundColor: headBg }]}>
        <View style={s.placeLeft}>
          <View style={s.placeIcon}><Icon size={20} color={tint} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.placeTitle}>{title}</Text>
            {subtitle}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {withSms ? <SmallIconButton icon={MessageSquare} label="Message" onPress={() => sms(phone)} /> : null}
          {phone ? <SmallIconButton icon={Phone} label="Call" onPress={() => call(phone)} /> : null}
        </View>
      </View>
      <View style={{ padding: 16 }}>{children}</View>
      {badge}
    </Card>
  );
}

export function NavigateButton({ title, onPress, disabled, dark }) {
  return <Button title={title} icon={Navigation} onPress={onPress} disabled={disabled} variant={dark ? "dark" : "outline"} />;
}

export function ItemsCard({ order, isReturn, expanded, onToggle }) {
  const list = (isReturn ? order.returnItems : order.items) || [];
  return (
    <Card style={s.place}>
      <Pressable onPress={onToggle} style={s.itemsHead} accessibilityRole="button" accessibilityState={{ expanded }}>
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <View style={s.itemsIcon}><Package size={20} color="#9333EA" /></View>
          <Text style={s.itemsTitle}>Order Items</Text>
          <View style={s.count}><Text style={s.countText}>{order.items?.length || 0} items</Text></View>
        </View>
        <View style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}><ChevronDown size={20} color="#9CA3AF" /></View>
      </Pressable>
      {expanded ? (
        <View style={s.itemsBody}>
          {list.map((item, i) => (
            <View key={i} style={s.itemRow}>
              <View style={{ flexDirection: "row", alignItems: "center", flex: 1, paddingRight: 8 }}>
                <Text style={s.qty}>x{item.quantity}</Text>
                <Text style={s.itemName}>{item.name}</Text>
              </View>
              <Text style={s.itemPrice}>Rs.{item.price * item.quantity}</Text>
            </View>
          ))}
          <View style={s.totalRow}>
            <Text style={s.totalLabel}>Total Bill</Text>
            <Text style={s.totalValue}>Rs.{order.pricing?.total}</Text>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  iconBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: colors.slate200, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  accept: { backgroundColor: "#000", borderRadius: 32, padding: 28, alignItems: "center", marginBottom: 8, elevation: 6 },
  acceptIcon: { width: 64, height: 64, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", marginBottom: 20 },
  acceptTitle: { fontFamily: fonts.black, fontSize: 24, color: "#fff", marginBottom: 4 },
  acceptSub: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 22, color: "#EEEEFF", textAlign: "center" },
  accTwo: { flexDirection: "row", gap: 16, width: "100%", paddingTop: 20 },
  accBox: { flex: 1, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  accBoxLabel: { fontFamily: fonts.bold, fontSize: 10, color: "#D8D8FF", marginBottom: 4 },
  accBoxValue: { fontFamily: fonts.black, fontSize: 20, color: "#fff" },
  accItem: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "rgba(255,255,255,0.1)", padding: 8, borderRadius: 12, marginTop: 8 },
  accImg: { width: 48, height: 48, borderRadius: 8, backgroundColor: "#fff", overflow: "hidden" },
  accItemName: { fontFamily: fonts.bold, fontSize: 14, color: "#fff" },
  accItemQty: { fontFamily: fonts.medium, fontSize: 10, color: "#D8D8FF" },
  reason: { width: "100%", backgroundColor: "rgba(30,30,90,0.3)", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "rgba(136,136,255,0.2)", marginTop: 12 },
  reasonText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: "#fff" },
  reasonDetail: { fontFamily: fonts.regular, fontSize: 10, color: "#EEEEFF", fontStyle: "italic", marginTop: 4 },
  reasonImg: { width: 40, height: 40, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" },
  acceptBtn: { width: "100%", height: 56, borderRadius: 16, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", marginTop: 24 },
  acceptBtnText: { fontFamily: fonts.black, fontSize: 18, color: "#111827" },
  taken: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#FEF2F2", borderWidth: 1, borderColor: "#FEE2E2", borderRadius: 16, padding: 16 },
  takenText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: "#B91C1C" },
  cancel: { backgroundColor: "rgba(254,242,242,0.9)", borderRadius: 24, padding: 24, borderWidth: 1, borderColor: "#FECACA", alignItems: "center" },
  cancelIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: "#FEE2E2", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  cancelTitle: { fontFamily: fonts.black, fontSize: 18, color: "#7F1D1D", marginBottom: 4 },
  cancelText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: "#B91C1C", textAlign: "center" },
  cancelOn: { fontFamily: fonts.semibold, fontSize: 10, color: "#EF4444", marginTop: 8 },
  done: { backgroundColor: "rgba(236,253,245,0.9)", borderRadius: 24, padding: 24, borderWidth: 1, borderColor: "#A7F3D0" },
  doneHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
  doneIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: "#D1FAE5", alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: fonts.black, fontSize: 16, color: "#022C22" },
  doneSub: { fontFamily: fonts.regular, fontSize: 12, color: "#047857" },
  doneRow: { flexDirection: "row", gap: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#D1FAE5" },
  doneBox: { flex: 1, backgroundColor: "rgba(255,255,255,0.8)", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: "#D1FAE5" },
  doneBoxLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.6, color: "#059669", marginBottom: 2 },
  doneBoxValue: { fontFamily: fonts.black, fontSize: 14, color: "#022C22" },
  eta: { backgroundColor: "#FFF8E8", borderRadius: 24, padding: 16, borderWidth: 1, borderColor: "#F4D98B", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16 },
  etaLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  etaIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: "#F6E7BF", alignItems: "center", justifyContent: "center" },
  etaLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, color: "#C85D00" },
  etaValue: { fontFamily: fonts.black, fontSize: 20, lineHeight: 24, color: "#8B3F00" },
  etaDist: { backgroundColor: "rgba(255,255,255,0.8)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: "#F4D98B" },
  etaDistText: { fontFamily: fonts.bold, fontSize: 11, color: "#C87400" },
  stepCard: { borderRadius: 24, padding: 24, borderWidth: 1, borderColor: "#F1F5F9" },
  stepRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, marginBottom: 8 },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotText: { fontFamily: fonts.bold, fontSize: 12 },
  line: { flex: 1, height: 4, borderRadius: 2 },
  stepLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 8, paddingHorizontal: 1 },
  stepLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, textAlign: "center" },
  place: { borderRadius: 24, borderWidth: 1, borderColor: "#F1F5F9", overflow: "hidden" },
  placeHead: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
  placeLeft: { flexDirection: "row", alignItems: "center", flex: 1, paddingRight: 8 },
  placeIcon: { padding: 8, backgroundColor: "#fff", borderRadius: 999, marginRight: 12, elevation: 1 },
  placeTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1F2937" },
  itemsHead: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  itemsIcon: { padding: 8, backgroundColor: "#F3E8FF", borderRadius: 8, marginRight: 12 },
  itemsTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1F2937" },
  count: { marginLeft: 8, backgroundColor: "#F3F4F6", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  countText: { fontFamily: fonts.regular, fontSize: 12, color: "#6B7280" },
  itemsBody: { padding: 16, borderTopWidth: 1, borderTopColor: "#F3F4F6", backgroundColor: "rgba(249,250,251,0.5)", gap: 12 },
  itemRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  qty: { fontFamily: fonts.bold, fontSize: 12, color: "#6B7280", marginRight: 12, minWidth: 28, textAlign: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 4, paddingVertical: 2 },
  itemName: { fontFamily: fonts.medium, fontSize: 14, color: "#1F2937", flexShrink: 1 },
  itemPrice: { fontFamily: fonts.bold, fontSize: 14, color: "#4B5563" },
  totalRow: { paddingTop: 12, marginTop: 8, borderTopWidth: 1, borderTopColor: "#E5E7EB", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { fontFamily: fonts.regular, fontSize: 14, color: "#6B7280" },
  totalValue: { fontFamily: fonts.bold, fontSize: 18, color: "#111827" },
});

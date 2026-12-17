import { View, Text, StyleSheet } from "react-native";
import { Check, Clock, Truck } from "lucide-react-native";
import { getLegacyStatusFromOrder } from "../utils/orderStatus";
import { colors, fonts } from "../theme";

// Port of customer/components/order/OrderProgressTracker.jsx
const GREEN = "#1e7145";

const standardSteps = [
  { id: "pending", label: "Order Placed", subLabel: "We have received your order" },
  { id: "confirmed", label: "Order Confirmed", subLabel: "Your order has been confirmed" },
  { id: "packed", label: "Order Packed", subLabel: "Your order is packed and ready" },
  { id: "out_for_delivery", label: "Out for Delivery", subLabel: "Your order is on the way" },
  { id: "delivered", label: "Delivered", subLabel: "Order has been delivered" },
];
const courierSteps = [
  { id: "pending", label: "Order Placed", subLabel: "We have received your order" },
  { id: "confirmed", label: "Order Confirmed", subLabel: "Seller confirmed order" },
  { id: "packed", label: "Shipment Booked", subLabel: "Packed and handed to courier" },
  { id: "pickup_scheduled", label: "Pickup Scheduled", subLabel: "Courier pickup booked" },
  { id: "in_transit", label: "Shipped", subLabel: "On its way to your city" },
  { id: "out_for_delivery", label: "Out for Delivery", subLabel: "Out for doorstep delivery" },
  { id: "delivered", label: "Delivered", subLabel: "Order safely delivered" },
];

export default function OrderProgressTracker({ order, estimatedArrivalText = "12:45 PM", arrivingInText = "8 mins", totalDistanceText = "—" }) {
  const status = getLegacyStatusFromOrder(order);
  const isShiprocket = order?.fulfillmentType === "SHIPROCKET";
  const shiprocket = order?.shiprocket || {};
  const srStatus = String(shiprocket.currentStatus || "").toUpperCase();

  const courierStageIndex = () => {
    if (status === "delivered" || srStatus === "DELIVERED") return 6;
    if (status === "out_for_delivery" || srStatus === "OUT_FOR_DELIVERY") return 5;
    if (["IN_TRANSIT", "PICKED_UP", "SHIPPED", "REACHED_AT_DESTINATION_HUB"].includes(srStatus)) return 4;
    if (srStatus === "PICKUP_SCHEDULED" || srStatus === "PICKUP_QUEUED" || shiprocket.pickupScheduledAt || shiprocket.history?.some((h) => String(h.code || h.status || "").toUpperCase() === "PICKUP_SCHEDULED")) return 3;
    if (status === "packed" || shiprocket.awb) return 2;
    if (status === "confirmed") return 1;
    return 0;
  };

  const steps = isShiprocket ? courierSteps : standardSteps;
  const statusList = ["pending", "confirmed", "packed", "out_for_delivery", "delivered"];
  let current = isShiprocket ? courierStageIndex() : statusList.indexOf(status);

  if (status === "cancelled") {
    return (
      <View style={styles.cancelled}>
        <Text style={styles.cancelledText}>Order Cancelled</Text>
      </View>
    );
  }
  if (current === -1) current = 0;

  return (
    <View style={styles.card}>
      <View style={{ gap: 24 }}>
        {steps.map((step, index) => {
          const isCompleted = index <= current;
          const isActive = index === current && status !== "delivered";
          const lineActive = index < current;
          return (
            <View key={step.id} style={{ flexDirection: "row", alignItems: "flex-start", gap: 16 }}>
              {index < steps.length - 1 && <View style={[styles.line, { backgroundColor: lineActive ? GREEN : colors.slate200 }]} />}
              <View style={styles.dotWrap}>
                {isCompleted ? (
                  <View style={styles.dotDone}>
                    <Check size={12} color="#fff" strokeWidth={4} />
                  </View>
                ) : (
                  <View style={styles.dotTodo} />
                )}
              </View>
              <View style={{ paddingTop: 2, flex: 1 }}>
                <Text style={[styles.stepLabel, { color: isActive ? GREEN : isCompleted ? colors.slate800 : colors.slate400 }]}>{step.label}</Text>
                <Text style={styles.stepSub}>{step.subLabel}</Text>
              </View>
            </View>
          );
        })}
      </View>

      {status !== "delivered" && (
        <View style={styles.eta}>
          {status === "pending" && !isShiprocket ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Clock size={18} color={colors.slate400} />
              <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.slate600 }}>Waiting for the seller to confirm</Text>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                <View style={styles.etaIcon}>{isShiprocket ? <Truck size={17} color={colors.slate600} /> : <Clock size={17} color={colors.slate600} />}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.etaLabel}>{isShiprocket ? "Expected delivery" : "Arriving by"}</Text>
                  <Text style={styles.etaValue}>{estimatedArrivalText}</Text>
                </View>
              </View>
              {(!isShiprocket || shiprocket.courierName) && (
                <View style={{ alignItems: "flex-end" }}>
                  {isShiprocket ? (
                    <>
                      <Text style={styles.etaLabel}>Delivery partner</Text>
                      <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 }}>{shiprocket.courierName}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: GREEN }}>{arrivingInText}</Text>
                      {totalDistanceText && totalDistanceText !== "—" && <Text style={styles.etaLabel}>{totalDistanceText} away</Text>}
                    </>
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cancelled: { backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FECDD3", borderRadius: 24, padding: 20 },
  cancelledText: { textAlign: "center", fontFamily: fonts.semibold, color: "#BE123C", fontSize: 14 },
  card: { backgroundColor: "#fff", borderRadius: 24, padding: 24, borderWidth: 1, borderColor: colors.slate100, shadowColor: "#0F172A", shadowOpacity: 0.05, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  line: { position: "absolute", left: 11, top: 24, bottom: -24, width: 2 },
  dotWrap: { width: 24, height: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  dotDone: { width: 20, height: 20, borderRadius: 10, backgroundColor: GREEN, alignItems: "center", justifyContent: "center" },
  dotTodo: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.slate300 },
  stepLabel: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 16 },
  stepSub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500, marginTop: 4 },
  eta: { marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.slate100 },
  etaIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  etaLabel: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  etaValue: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate900 },
});

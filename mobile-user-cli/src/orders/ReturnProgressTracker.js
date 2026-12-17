import { View, Text, StyleSheet } from "react-native";
import { CheckCircle2, Circle, ClipboardCheck, Truck, PackageCheck, Wallet, XCircle } from "lucide-react-native";
import { colors, fonts } from "../theme";

// Port of customer/components/order/ReturnProgressTracker.jsx
const RETURN_STEPS = [
  { id: "return_requested", label: "Return Requested", icon: ClipboardCheck },
  { id: "return_approved", label: "Return Approved", icon: CheckCircle2 },
  { id: "return_pickup_assigned", label: "Pickup Assigned", icon: Truck },
  { id: "return_in_transit", label: "In Transit", icon: Truck },
  { id: "returned", label: "Delivered to Store", icon: PackageCheck },
  { id: "refund_completed", label: "Refund Completed", icon: Wallet },
];
const STATUS_INDEX = {
  ...RETURN_STEPS.reduce((acc, step, idx) => {
    acc[step.id] = idx;
    return acc;
  }, {}),
  return_drop_pending: 3,
  returned: 4,
  qc_passed: 4,
  refund_completed: 5,
};
const rejectedSteps = [
  { id: "return_requested", label: "Return Requested", icon: ClipboardCheck },
  { id: "return_rejected", label: "Return Rejected", icon: XCircle },
];
const qcFailedSteps = [
  { id: "return_requested", label: "Return Requested", icon: ClipboardCheck },
  { id: "return_approved", label: "Return Approved", icon: CheckCircle2 },
  { id: "returned", label: "Delivered to Store Hub", icon: PackageCheck },
  { id: "qc_failed", label: "QC Inspection Failed", icon: XCircle },
];

export default function ReturnProgressTracker({ returnStatus }) {
  const status = String(returnStatus || "").trim();
  if (!status || status === "none") return null;
  const isRejected = status === "return_rejected";
  const isQcFailed = status === "qc_failed";
  const currentIndex = typeof STATUS_INDEX[status] === "number" ? STATUS_INDEX[status] : 0;
  const steps = isRejected ? rejectedSteps : isQcFailed ? qcFailedSteps : RETURN_STEPS;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Return Status</Text>
      <View style={{ gap: 16 }}>
        {steps.map((step, index) => {
          const Icon = step.icon;
          const isFailedStep = (isRejected && step.id === "return_rejected") || (isQcFailed && step.id === "qc_failed");
          const isCompleted = isRejected ? true : isQcFailed ? index < steps.length - 1 : status === "refund_completed" ? true : index < currentIndex;
          const isActive = isFailedStep ? true : status !== "refund_completed" && index === currentIndex;
          const circle = isFailedStep
            ? { backgroundColor: "#FFE4E6", borderWidth: 1, borderColor: "#FDA4AF" }
            : isCompleted
              ? { backgroundColor: colors.primary }
              : isActive
                ? { backgroundColor: "#FEF3C7", borderWidth: 1, borderColor: "#FCD34D" }
                : { backgroundColor: colors.slate100 };
          const iconColor = isFailedStep ? "#E11D48" : isCompleted ? "#fff" : isActive ? "#B45309" : colors.slate400;
          const textColor = isFailedStep ? "#BE123C" : isCompleted ? colors.slate900 : isActive ? "#B45309" : colors.slate400;
          return (
            <View key={step.id}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={[styles.circle, circle]}>
                  {isFailedStep ? <XCircle size={18} color={iconColor} /> : isCompleted ? <CheckCircle2 size={18} color={iconColor} /> : isActive ? <Icon size={18} color={iconColor} /> : <Circle size={18} color={iconColor} />}
                </View>
                <Text style={[styles.label, { color: textColor }]}>{step.label}</Text>
              </View>
              {index < steps.length - 1 && <View style={[styles.line, { backgroundColor: isCompleted ? colors.primary : colors.slate200 }]} />}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 24, padding: 20, borderWidth: 1, borderColor: colors.slate100 },
  title: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800, marginBottom: 16 },
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: fonts.bold, fontSize: 14, flex: 1 },
  line: { position: "absolute", left: 19, top: 40, height: 16, width: 2 },
});

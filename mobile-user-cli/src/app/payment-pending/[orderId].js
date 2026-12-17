import RequireAuth from "../../auth/RequireAuth";
import PaymentPendingScreen from "../../checkout/PaymentPendingScreen";

export default function PaymentPendingRoute() {
  return (
    <RequireAuth>
      <PaymentPendingScreen />
    </RequireAuth>
  );
}

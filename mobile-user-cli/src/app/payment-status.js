import RequireAuth from "../auth/RequireAuth";
import PaymentStatusScreen from "../checkout/PaymentStatusScreen";

export default function PaymentStatusRoute() {
  return (
    <RequireAuth>
      <PaymentStatusScreen />
    </RequireAuth>
  );
}

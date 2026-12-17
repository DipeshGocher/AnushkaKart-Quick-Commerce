import RequireAuth from "../auth/RequireAuth";
import PaymentScreen from "../checkout/PaymentScreen";

export default function PaymentRoute() {
  return (
    <RequireAuth>
      <PaymentScreen />
    </RequireAuth>
  );
}

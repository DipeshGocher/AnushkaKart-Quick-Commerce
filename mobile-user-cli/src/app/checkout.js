import RequireAuth from "../auth/RequireAuth";
import CheckoutScreen from "../checkout/CheckoutScreen";

export default function CheckoutRoute() {
  return (
    <RequireAuth>
      <CheckoutScreen />
    </RequireAuth>
  );
}

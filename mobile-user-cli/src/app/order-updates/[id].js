import RequireAuth from "../../auth/RequireAuth";
import OrderUpdatesScreen from "../../orders/OrderUpdatesScreen";

export default function OrderUpdatesRoute() {
  return (
    <RequireAuth>
      <OrderUpdatesScreen />
    </RequireAuth>
  );
}

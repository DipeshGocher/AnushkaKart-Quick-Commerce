import RequireAuth from "../../../auth/RequireAuth";
import OrdersScreen from "../../../orders/OrdersScreen";

export default function OrdersRoute() {
  return (
    <RequireAuth>
      <OrdersScreen />
    </RequireAuth>
  );
}

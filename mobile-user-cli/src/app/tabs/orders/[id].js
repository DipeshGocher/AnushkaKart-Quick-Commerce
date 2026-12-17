import RequireAuth from "../../../auth/RequireAuth";
import OrderDetailScreen from "../../../orders/OrderDetailScreen";

export default function OrderDetailRoute() {
  return (
    <RequireAuth>
      <OrderDetailScreen />
    </RequireAuth>
  );
}

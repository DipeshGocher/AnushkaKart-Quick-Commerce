import { Redirect } from "../navigation/router";
import { useAuth } from "../auth/AuthContext";
import DeliveryAuth from "../auth/DeliveryAuth";

export default function AuthRoute() {
  const { ready, isAuthenticated } = useAuth();
  if (!ready) return null;
  if (isAuthenticated) return <Redirect href="/" />;
  return <DeliveryAuth />;
}

import { Redirect } from "../navigation/router";
import { useAuth } from "../auth/AuthContext";
import AuthScreen from "../auth/AuthScreen";

export default function AuthRoute() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Redirect href="/" />;
  return <AuthScreen />;
}

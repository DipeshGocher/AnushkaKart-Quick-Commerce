import { View, ActivityIndicator } from "react-native";
import { Redirect, usePathname, useGlobalSearchParams } from "../navigation/router";
import { useAuth } from "./AuthContext";

// Port of core/guards/ProtectedRoute.jsx (customer part): wait for the stored session, then send a guest to /login
// and come back to the same page afterwards.
// keep ?fromBuyNow=1 style params so the page opens the same way after login
const withQuery = (pathname, search) => {
  const pairs = Object.entries(search || {})
    .filter(([, v]) => typeof v === "string" && v)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return pairs.length ? `${pathname}?${pairs.join("&")}` : pathname;
};

export default function RequireAuth({ children }) {
  const { isAuthenticated, ready } = useAuth();
  const pathname = usePathname();
  const search = useGlobalSearchParams();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" }}>
        <ActivityIndicator size="large" color="#6666FF" />
      </View>
    );
  }
  if (!isAuthenticated) {
    // Spinner (not a blank page) while the login screen opens.
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" }}>
        <ActivityIndicator size="large" color="#6666FF" />
        <Redirect href={{ pathname: "/login", params: { from: withQuery(pathname, search) } }} />
      </View>
    );
  }
  return children;
}

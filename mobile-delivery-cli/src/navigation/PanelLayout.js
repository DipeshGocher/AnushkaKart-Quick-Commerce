import { View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Redirect, usePathname } from "./router";
import { useAuth } from "../auth/AuthContext";
import { DeliveryProvider } from "../panel/DeliveryContext";
import OfferAlert from "../panel/OfferAlert";
import BottomNav, { showBottomNav } from "../panel/BottomNav";
import { colors } from "../theme";
import { ROUTES } from "./routes";

const PanelStack = createNativeStackNavigator();
const PANEL_ROUTES = ROUTES.filter((r) => r.group);

// The rider app: login guard, the global offer alert + online polling/location, and the floating bottom bar
// around every page (web: modules/delivery/layout/DeliveryLayout.jsx).
export default function PanelLayout() {
  const { ready, isAuthenticated } = useAuth();
  const pathname = usePathname();
  if (!ready) return null;
  if (!isAuthenticated) return <Redirect href="/auth" />;
  return (
    <DeliveryProvider pathname={pathname}>
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <View style={{ flex: 1 }}>
          <PanelStack.Navigator initialRouteName="index" screenOptions={{ headerShown: false, animation: "none", contentStyle: { backgroundColor: colors.page } }}>
            {PANEL_ROUTES.map((r) => (
              <PanelStack.Screen key={r.name} name={r.name} component={r.component} />
            ))}
          </PanelStack.Navigator>
        </View>
        {showBottomNav(pathname) ? <BottomNav /> : null}
        <OfferAlert />
      </View>
    </DeliveryProvider>
  );
}

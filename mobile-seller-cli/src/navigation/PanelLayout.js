import { useState } from "react";
import { View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Redirect, usePathname } from "./router";
import { useAuth } from "../auth/AuthContext";
import { PanelProvider } from "../panel/PanelContext";
import { BottomNav, Drawer, Topbar } from "../panel/Shell";
import Alerts from "../panel/Alerts";
import { colors } from "../theme";
import { ROUTES } from "./routes";

const PanelStack = createNativeStackNavigator();
const PANEL_ROUTES = ROUTES.filter((r) => r.group);

// The seller panel: topbar + drawer + floating bottom nav around every page (web: shared/layout/DashboardLayout.jsx).
export default function PanelLayout() {
  const { ready, isAuthenticated } = useAuth();
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  if (!ready) return null;
  if (!isAuthenticated) return <Redirect href="/auth" />;
  return (
    <PanelProvider pathname={pathname}>
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <Topbar onMenu={() => setMenu(true)} />
        <View style={{ flex: 1 }}>
          <PanelStack.Navigator initialRouteName="index" screenOptions={{ headerShown: false, animation: "none", contentStyle: { backgroundColor: colors.page } }}>
            {PANEL_ROUTES.map((r) => (
              <PanelStack.Screen key={r.name} name={r.name} component={r.component} />
            ))}
          </PanelStack.Navigator>
        </View>
        <BottomNav />
        <Drawer visible={menu} onClose={() => setMenu(false)} />
        <Alerts />
      </View>
    </PanelProvider>
  );
}

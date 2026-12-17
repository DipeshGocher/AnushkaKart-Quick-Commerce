import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import AppStatusBar from "../components/AppStatusBar";
import PanelLayout from "./PanelLayout";
import { ROUTES } from "./routes";
import { flushPendingNavigation, navigationRef, syncNavigationState } from "./router";
import { openInitialUrl, useDeepLinks } from "./deepLinks";
import { colors } from "../theme";

const Stack = createNativeStackNavigator();
const STACK_ROUTES = ROUTES.filter((r) => !r.group);

export default function AppNavigator() {
  useDeepLinks();
  return (
    <NavigationContainer
      ref={navigationRef}
      onReady={() => {
        syncNavigationState();
        flushPendingNavigation();
        openInitialUrl();
      }}
      onStateChange={syncNavigationState}
    >
      <AppStatusBar style="dark" />
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page } }}>
        <Stack.Screen name="Panel" component={PanelLayout} />
        {STACK_ROUTES.map((r) => (
          <Stack.Screen key={r.name} name={r.name} component={r.component} />
        ))}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

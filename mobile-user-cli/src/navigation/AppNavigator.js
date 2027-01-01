import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import AppStatusBar from "../components/AppStatusBar";
import TabBar from "./TabBar";
import { ROUTES } from "./routes";
import { flushPendingNavigation, navigationRef, syncNavigationState, usePathname } from "./router";
import { openInitialUrl, useDeepLinks } from "./deepLinks";

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Status bar icons: the web colours the bar blue on Home, Products and the category pages (white icons) and white elsewhere.
const COLOURED_HEADER = (p) => p === "/" || p === "/products" || p.startsWith("/category");

const TAB_ROUTES = ROUTES.filter((r) => r.tab);
const STACK_ROUTES = ROUTES.filter((r) => !r.tab);

// Pages that live inside the tab group keep the bottom bar (like the web); only Home, Categories, Products and
// Profile are buttons in it.
function TabsScreen() {
  const pathname = usePathname();
  return (
    <>
      <AppStatusBar style={COLOURED_HEADER(pathname) ? "light" : "dark"} />
      <Tab.Navigator initialRouteName="index" tabBar={(props) => <TabBar {...props} />} backBehavior="history" screenOptions={{ headerShown: false }}>
        {TAB_ROUTES.map((r) => (
          <Tab.Screen key={r.name} name={r.name} component={r.component} />
        ))}
      </Tab.Navigator>
    </>
  );
}

export default function AppNavigator({ initialState }) {
  useDeepLinks();
  return (
    <NavigationContainer
      ref={navigationRef}
      initialState={initialState}
      onReady={() => {
        syncNavigationState();
        flushPendingNavigation();
        // a reopened app still carries the link it was first started with: stay on the saved page
        if (!initialState) openInitialUrl();
      }}
      onStateChange={syncNavigationState}
    >
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#FFFFFF" } }}>
        <Stack.Screen name="Tabs" component={TabsScreen} />
        {STACK_ROUTES.map((r) => (
          <Stack.Screen
            key={r.name}
            name={r.name}
            component={r.component}
            options={r.name === "location" ? { presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } } : undefined}
          />
        ))}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

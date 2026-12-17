import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { SettingsProvider } from "./settings/SettingsContext";
import { LocationProvider } from "./location/LocationContext";
import { CartProvider } from "./cart/CartContext";
import { WishlistProvider } from "./cart/WishlistContext";
import { VariantSelectionProvider } from "./product/VariantSelection";
import usePushNotifications from "./push/usePushNotifications";
import ErrorBoundary from "./components/ErrorBoundary";
import AppNavigator from "./navigation/AppNavigator";
import { hideAsync, preventAutoHideAsync } from "./native/splash";

preventAutoHideAsync().catch(() => {});

function Root() {
  const { ready } = useAuth();
  usePushNotifications();
  useEffect(() => {
    if (ready) hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;
  return <AppNavigator />;
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <AuthProvider>
            <SettingsProvider>
              <LocationProvider>
                <CartProvider>
                  <WishlistProvider>
                    <VariantSelectionProvider>
                      <Root />
                    </VariantSelectionProvider>
                  </WishlistProvider>
                </CartProvider>
              </LocationProvider>
            </SettingsProvider>
          </AuthProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

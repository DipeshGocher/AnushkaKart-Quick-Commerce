import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { SettingsProvider } from "./settings/SettingsContext";
import { LocationProvider } from "./location/LocationContext";
import { CartProvider } from "./cart/CartContext";
import { WishlistProvider } from "./cart/WishlistContext";
import { VariantSelectionProvider } from "./product/VariantSelection";
import usePushNotifications from "./push/usePushNotifications";
import { startLive, refreshEverything } from "./live/live";
import { loadRestore, saveWhenLeaving } from "./restore/restore";
import ErrorBoundary from "./components/ErrorBoundary";
import AppNavigator from "./navigation/AppNavigator";
import { hideAsync, preventAutoHideAsync } from "./native/splash";

preventAutoHideAsync().catch(() => {});

// restored: Android closed the app in the background and is now opening it again (see MainActivity)
function Root({ restored }) {
  const { ready } = useAuth();
  // null = still reading the saved page
  const [restore, setRestore] = useState(restored ? null : { state: undefined });
  const shown = ready && restore !== null;
  usePushNotifications();
  useEffect(() => {
    let alive = true;
    loadRestore(restored).then((state) => alive && restored && setRestore({ state }));
    const stop = saveWhenLeaving();
    return () => {
      alive = false;
      stop();
    };
  }, [restored]);
  useEffect(() => {
    if (shown) hideAsync().catch(() => {});
  }, [shown]);
  // the saved data is on screen at once; now read it again, quietly
  useEffect(() => {
    if (!shown || !restore.state) return undefined;
    const timer = setTimeout(refreshEverything, 1500);
    return () => clearTimeout(timer);
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  // notices changes made by the admin or a seller while the app is open, and when it comes back
  useEffect(() => startLive(), []);
  if (!shown) return null;
  return <AppNavigator initialState={restore.state} />;
}

export default function App({ restored = false }) {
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
                      <Root restored={restored} />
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

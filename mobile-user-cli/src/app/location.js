import { View } from "react-native";
import { useRouter } from "../navigation/router";
import LocationDrawer from "../location/LocationDrawer";

// The header location pill opens the "Select delivery location" sheet (web LocationDrawer). It is a route so the
// Android back button closes it; the page behind stays visible (transparent modal, see _layout.js).
export default function LocationScreen() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: "transparent" }}>
      <LocationDrawer isOpen onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
    </View>
  );
}

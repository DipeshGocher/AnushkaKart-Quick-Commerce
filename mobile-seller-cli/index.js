import "react-native-gesture-handler";
import { AppRegistry } from "react-native";
import { getMessaging, setBackgroundMessageHandler } from "@react-native-firebase/messaging";
import notifee from "@notifee/react-native";
import App from "./src/App";
import { showBanner, handleBackgroundNotificationEvent } from "./src/native/notifications";
import { isOrderRing, showOrderRing } from "./src/native/orderRing";
import { name as appName } from "./app.json";

// Push while the app is in the background or closed: notification messages are drawn by Android itself;
// data-only messages are drawn here.
setBackgroundMessageHandler(getMessaging(), async (msg) => {
  if (isOrderRing(msg)) await showOrderRing(msg);
  else if (!msg?.notification) await showBanner(msg);
});
// a tap on a notification the app drew itself, while it was in the background or closed
notifee.onBackgroundEvent(async (event) => handleBackgroundNotificationEvent(event));

AppRegistry.registerComponent(appName, () => App);

import { useEffect, useRef } from "react";
import { useRouter } from "../navigation/router";
import * as Notifications from "../native/notifications";
import { useAuth } from "../auth/AuthContext";
import { registerPush, listenForTokenChange } from "./pushClient";
import { routeFromNotificationData } from "./notificationLink";

// Mount once inside the router and AuthProvider: registers the device after login and opens the right page
// when a notification is tapped (also when the tap started the app).
export default function usePushNotifications() {
  const router = useRouter();
  const { isAuthenticated, ready } = useAuth();
  const last = Notifications.useLastNotificationResponse();
  const handled = useRef("");

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const timer = setTimeout(() => registerPush().catch(() => {}), 1500); // after the first screen is up
    const off = listenForTokenChange();
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!ready || !last) return;
    if (last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = last.notification?.request?.identifier || "";
    if (id && handled.current === id) return;
    handled.current = id;
    const path = routeFromNotificationData(last.notification?.request?.content?.data);
    if (path) router.push(path);
  }, [last, ready]); // eslint-disable-line react-hooks/exhaustive-deps
}

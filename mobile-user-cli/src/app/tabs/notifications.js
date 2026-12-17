import RequireAuth from "../../auth/RequireAuth";
import NotificationsScreen from "../../account/NotificationsScreen";

export default function Notifications() {
  return (
    <RequireAuth>
      <NotificationsScreen />
    </RequireAuth>
  );
}

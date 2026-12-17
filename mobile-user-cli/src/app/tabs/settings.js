import RequireAuth from "../../auth/RequireAuth";
import SettingsScreen from "../../account/SettingsScreen";

export default function Settings() {
  return (
    <RequireAuth>
      <SettingsScreen />
    </RequireAuth>
  );
}

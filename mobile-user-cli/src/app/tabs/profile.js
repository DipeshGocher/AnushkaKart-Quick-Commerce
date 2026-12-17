import RequireAuth from "../../auth/RequireAuth";
import ProfileScreen from "../../account/ProfileScreen";

export default function Profile() {
  return (
    <RequireAuth>
      <ProfileScreen />
    </RequireAuth>
  );
}

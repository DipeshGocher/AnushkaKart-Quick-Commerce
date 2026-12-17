import RequireAuth from "../../../auth/RequireAuth";
import EditProfileScreen from "../../../account/EditProfileScreen";

export default function EditProfile() {
  return (
    <RequireAuth>
      <EditProfileScreen />
    </RequireAuth>
  );
}

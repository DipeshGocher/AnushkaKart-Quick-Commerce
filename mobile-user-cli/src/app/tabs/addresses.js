import RequireAuth from "../../auth/RequireAuth";
import AddressesScreen from "../../account/AddressesScreen";

export default function Addresses() {
  return (
    <RequireAuth>
      <AddressesScreen />
    </RequireAuth>
  );
}

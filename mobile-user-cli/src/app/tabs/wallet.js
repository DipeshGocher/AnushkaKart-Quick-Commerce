import RequireAuth from "../../auth/RequireAuth";
import WalletScreen from "../../account/WalletScreen";

export default function Wallet() {
  return (
    <RequireAuth>
      <WalletScreen />
    </RequireAuth>
  );
}

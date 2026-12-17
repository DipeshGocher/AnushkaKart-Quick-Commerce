import RequireAuth from "../../auth/RequireAuth";
import TransactionsScreen from "../../account/TransactionsScreen";

export default function Transactions() {
  return (
    <RequireAuth>
      <TransactionsScreen />
    </RequireAuth>
  );
}

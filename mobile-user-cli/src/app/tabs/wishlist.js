import RequireAuth from "../../auth/RequireAuth";
import WishlistScreen from "../../account/WishlistScreen";

export default function Wishlist() {
  return (
    <RequireAuth>
      <WishlistScreen />
    </RequireAuth>
  );
}

import RequireAuth from "../auth/RequireAuth";
import ChatScreen from "../account/ChatScreen";

export default function Chat() {
  return (
    <RequireAuth>
      <ChatScreen />
    </RequireAuth>
  );
}

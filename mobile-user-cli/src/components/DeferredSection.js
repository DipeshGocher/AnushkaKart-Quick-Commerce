import { createContext, useContext, useState } from "react";
import { View } from "react-native";

// Web components/shared/DeferredSection.jsx: a below-the-fold part of the Home page (and its API calls) starts
// only when it is about to scroll into view (700px before). Once shown it stays shown for the session.
export const ScrollPositionContext = createContext({ bottom: 0 });
const shownBefore = new Set();

export default function DeferredSection({ id, children, minHeight = 260, rootMargin = 700 }) {
  const { bottom } = useContext(ScrollPositionContext);
  const [top, setTop] = useState(null);
  const show = (id && shownBefore.has(id)) || (top !== null && top < bottom + rootMargin);
  if (show && id) shownBefore.add(id);
  if (show) return children;
  return <View onLayout={(e) => setTop(e.nativeEvent.layout.y)} style={{ minHeight }} />;
}

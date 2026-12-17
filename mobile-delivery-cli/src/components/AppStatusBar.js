import { StatusBar } from "react-native";

// style "light" = white icons (dark background), "dark" = dark icons. The bar is transparent: pages draw behind it.
export default function AppStatusBar({ style = "dark" }) {
  return <StatusBar barStyle={style === "light" ? "light-content" : "dark-content"} translucent backgroundColor="transparent" />;
}
export { AppStatusBar as StatusBar };
